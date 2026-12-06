//! Structured output for control calls (memory router, Stage planner, cleanup): the answer is bound
//! to a JSON schema derived from the Rust type, so local models cannot emit broken JSON, prose or
//! code fences. Only for providers known to accept `response_format: json_schema`; the lenient
//! parsers stay as the fallback for all others.

use schemars::JsonSchema;
use serde_json::Value;

use crate::modules::providers::LlmProviderType;

/// A schema with the name OpenAI-style APIs require.
#[derive(Debug, Clone)]
pub struct ResponseSchema {
    pub name: &'static str,
    pub schema: Value,
}

impl ResponseSchema {
    /// Schema of `T` in draft 7 (`definitions`, understood by llama.cpp's grammar converter and
    /// by the cloud APIs), without the keywords some of them reject.
    pub fn of<T: JsonSchema>(name: &'static str) -> Self {
        let generator = schemars::generate::SchemaSettings::draft07().into_generator();
        let mut schema = generator.into_root_schema_for::<T>().to_value();
        clean(&mut schema);
        if let Some(map) = schema.as_object_mut() {
            map.remove("$schema");
            map.remove("title");
        }
        Self { name, schema }
    }
}

/// Number formats like `uint32` are no JSON Schema formats: llama.cpp and some APIs stumble.
fn clean(value: &mut Value) {
    match value {
        Value::Object(map) => {
            if map.get("format").and_then(Value::as_str).is_some_and(|f| {
                f.starts_with("int") || f.starts_with("uint") || f == "float" || f == "double"
            }) {
                map.remove("format");
            }
            // Doc comments; a property *named* `description` is an object and stays.
            if map.get("description").is_some_and(Value::is_string) {
                map.remove("description");
            }
            // Every field required ("strict"): without `required` llama.cpp's grammar lets the
            // model answer `{}` and skip the work (measured: memory router lost every result).
            // Empty stays possible through `null` and `[]`; `default` would only invite omission.
            if let Some(Value::Object(props)) = map.get_mut("properties") {
                let keys: Vec<Value> = props.keys().cloned().map(Value::String).collect();
                for prop in props.values_mut() {
                    if let Some(p) = prop.as_object_mut() {
                        p.remove("default");
                    }
                }
                map.insert("required".into(), Value::Array(keys));
            }
            map.values_mut().for_each(clean);
        }
        Value::Array(items) => items.iter_mut().for_each(clean),
        _ => {}
    }
}

/// `response_format` for the provider, or `None` where it is unknown or unsupported (Anthropic has
/// no such field; custom servers may reject it; DeepSeek only knows `json_object`).
pub fn response_format(provider: &LlmProviderType, schema: &ResponseSchema) -> Option<Value> {
    match provider {
        LlmProviderType::LocalLlama
        | LlmProviderType::OpenAi
        | LlmProviderType::OpenRouter
        | LlmProviderType::Gemini
        | LlmProviderType::Mistral => Some(serde_json::json!({
            "type": "json_schema",
            "json_schema": { "name": schema.name, "strict": false, "schema": schema.schema },
        })),
        LlmProviderType::DeepSeek => Some(serde_json::json!({ "type": "json_object" })),
        LlmProviderType::Anthropic | LlmProviderType::Custom => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize, JsonSchema)]
    #[allow(dead_code)]
    struct Sample {
        count: u32,
        note: Option<String>,
        items: Vec<Inner>,
    }

    #[derive(serde::Deserialize, JsonSchema)]
    #[allow(dead_code)]
    struct Inner {
        /// Not sent to the model.
        id: i64,
        description: String,
    }

    #[test]
    fn schema_is_draft7_without_number_formats_or_descriptions() {
        let schema = ResponseSchema::of::<Sample>("sample").schema;
        let text = schema.to_string();
        assert!(
            !text.contains("uint32") && !text.contains("int64"),
            "{text}"
        );
        assert!(
            !text.contains("$schema") && !text.contains("Not sent"),
            "{text}"
        );
        assert!(text.contains("#/definitions/Inner"), "{text}");
        assert_eq!(required(&schema), ["count", "items", "note"]);
        assert_eq!(
            required(&schema["definitions"]["Inner"]),
            ["description", "id"]
        );
        assert!(schema["definitions"]["Inner"]["properties"]["description"].is_object());
    }

    #[test]
    fn control_call_schemas_name_their_fields() {
        let plan = ResponseSchema::of::<crate::modules::stage::GmPlan>("gm_plan").schema;
        assert!(required(&plan).contains(&"narration_plan".to_string()));
        assert!(required(&plan).contains(&"spawn_npcs".to_string()));
        assert!(plan["properties"]["spawn_npcs"].is_object());
        let router =
            ResponseSchema::of::<crate::modules::memory_pipeline::RouterResponse>("memory_router")
                .schema;
        assert!(router["properties"]["topic_plan"].is_object());
        assert!(router["properties"]["intentions_patch"].is_object());
        // Without `required` llama.cpp lets the model answer `{}`: every object names all fields.
        fn strict(value: &Value) {
            match value {
                Value::Object(map) => {
                    if let Some(Value::Object(props)) = map.get("properties") {
                        assert_eq!(required(value).len(), props.len(), "{value}");
                        assert!(
                            props.values().all(|p| p.get("default").is_none()),
                            "{value}"
                        );
                    }
                    map.values().for_each(strict);
                }
                Value::Array(items) => items.iter().for_each(strict),
                _ => {}
            }
        }
        strict(&router);
        strict(&plan);
    }

    fn required(schema: &Value) -> Vec<String> {
        let mut keys: Vec<String> = schema["required"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|k| k.as_str().map(str::to_string))
            .collect();
        keys.sort();
        keys
    }

    #[test]
    fn only_known_providers_get_a_response_format() {
        let schema = ResponseSchema::of::<Sample>("sample");
        let local = response_format(&LlmProviderType::LocalLlama, &schema).unwrap();
        assert_eq!(local["type"], "json_schema");
        assert_eq!(local["json_schema"]["name"], "sample");
        assert_eq!(
            response_format(&LlmProviderType::DeepSeek, &schema).unwrap()["type"],
            "json_object"
        );
        assert!(response_format(&LlmProviderType::Anthropic, &schema).is_none());
        assert!(response_format(&LlmProviderType::Custom, &schema).is_none());
    }
}
