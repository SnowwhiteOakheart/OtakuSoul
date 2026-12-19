use crate::modules::inference::ChatRequest;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
#[derive(Default)]
pub enum LlmProviderType {
    #[default]
    LocalLlama,
    OpenRouter,
    Anthropic,
    OpenAi,
    DeepSeek,
    Gemini,
    Mistral,
    Custom,
}

impl LlmProviderType {
    pub fn default_endpoint(&self, local_port: u16) -> String {
        match self {
            LlmProviderType::LocalLlama => {
                format!("http://127.0.0.1:{}/v1/chat/completions", local_port)
            }
            LlmProviderType::OpenRouter => {
                "https://openrouter.ai/api/v1/chat/completions".to_string()
            }
            LlmProviderType::Anthropic => "https://api.anthropic.com/v1/messages".to_string(),
            LlmProviderType::OpenAi => "https://api.openai.com/v1/chat/completions".to_string(),
            LlmProviderType::DeepSeek => "https://api.deepseek.com/chat/completions".to_string(),
            LlmProviderType::Gemini => {
                "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
                    .to_string()
            }
            LlmProviderType::Mistral => "https://api.mistral.ai/v1/chat/completions".to_string(),
            LlmProviderType::Custom => "".to_string(),
        }
    }

    pub fn default_model(&self) -> &'static str {
        match self {
            LlmProviderType::LocalLlama => "local",
            LlmProviderType::OpenRouter => "anthropic/claude-sonnet-5",
            LlmProviderType::Anthropic => "claude-sonnet-5",
            LlmProviderType::OpenAi => "gpt-4o",
            LlmProviderType::DeepSeek => "deepseek-chat",
            LlmProviderType::Gemini => "gemini-pro-latest",
            LlmProviderType::Mistral => "mistral-large-latest",
            LlmProviderType::Custom => "default",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct OpenRouterModelInfo {
    pub id: String,
    pub name: String,
    pub context_length: Option<u64>,
    pub prompt_pricing: Option<String>,
    pub completion_pricing: Option<String>,
}

pub use otakusoul_stream::ParsedDelta;

pub struct ProviderRegistry;

impl ProviderRegistry {
    /// Detects provider from URL or explicitly configured provider type
    pub fn detect_provider(url: &str, provider_type: Option<&LlmProviderType>) -> LlmProviderType {
        if let Some(pt) = provider_type {
            return pt.clone();
        }

        let lower = url.to_lowercase();
        if lower.contains("anthropic.com") {
            LlmProviderType::Anthropic
        } else if lower.contains("openrouter.ai") {
            LlmProviderType::OpenRouter
        } else if lower.contains("deepseek.com") {
            LlmProviderType::DeepSeek
        } else if lower.contains("googleapis.com") {
            LlmProviderType::Gemini
        } else if lower.contains("openai.com") {
            LlmProviderType::OpenAi
        } else if lower.contains("mistral.ai") {
            LlmProviderType::Mistral
        } else if lower.contains("127.0.0.1") || lower.contains("localhost") {
            LlmProviderType::LocalLlama
        } else {
            LlmProviderType::Custom
        }
    }

    /// Formats request headers and JSON payload for the target provider
    pub fn build_http_request(
        client: &reqwest::Client,
        request: &ChatRequest,
    ) -> Result<reqwest::RequestBuilder, String> {
        Self::build_http_request_with(client, request, None)
    }

    /// Like `build_http_request`, with the answer bound to a JSON schema where the provider
    /// supports it (`structured_output::response_format`).
    pub fn build_http_request_with(
        client: &reqwest::Client,
        request: &ChatRequest,
        schema: Option<&crate::modules::structured_output::ResponseSchema>,
    ) -> Result<reqwest::RequestBuilder, String> {
        let provider = Self::detect_provider(&request.endpoint_url, request.provider.as_ref());

        match provider {
            LlmProviderType::Anthropic => Self::build_anthropic_request(client, request),
            _ => Self::build_openai_compatible_request(client, request, &provider, schema),
        }
    }

    /// Parses SSE delta according to provider format
    pub fn parse_sse_line(line: &str, provider: &LlmProviderType) -> ParsedDelta {
        otakusoul_stream::parse_sse_line(line, stream_format(provider))
    }

    fn build_anthropic_request(
        client: &reqwest::Client,
        request: &ChatRequest,
    ) -> Result<reqwest::RequestBuilder, String> {
        let mut req_builder = client
            .post(&request.endpoint_url)
            .header("anthropic-version", "2023-06-01")
            .header("content-type", "application/json");

        if let Some(key) = &request.api_key
            && !key.is_empty()
        {
            req_builder = req_builder.header("x-api-key", key);
        }

        // Separate system messages from conversation history; consecutive turns of the same
        // role are merged, because Anthropic requires alternating user/assistant turns.
        let mut system_parts = Vec::new();
        let mut turns: Vec<(&str, Vec<serde_json::Value>)> = Vec::new();

        for msg in &request.messages {
            if msg.role == "system" {
                system_parts.push(msg.content.clone());
                continue;
            }
            let role = if msg.role == "user" {
                "user"
            } else {
                "assistant"
            };
            let blocks = anthropic_blocks(msg);
            match turns.last_mut() {
                Some((last_role, last_blocks)) if *last_role == role => last_blocks.extend(blocks),
                _ => turns.push((role, blocks)),
            }
        }

        // The conversation must start with a user turn.
        if turns.first().is_none_or(|(role, _)| *role != "user") {
            turns.insert(
                0,
                (
                    "user",
                    vec![serde_json::json!({ "type": "text", "text": "Hallo." })],
                ),
            );
        }
        let normalized_messages: Vec<serde_json::Value> = turns
            .into_iter()
            .map(|(role, content)| serde_json::json!({ "role": role, "content": content }))
            .collect();

        let sampling = request.sampling.clone().unwrap_or_default();
        let model = request
            .model
            .clone()
            .unwrap_or_else(|| LlmProviderType::Anthropic.default_model().to_string());

        let mut body = serde_json::json!({
            "model": model,
            "messages": normalized_messages,
            "max_tokens": sampling.max_tokens.unwrap_or(2048),
            "stream": true,
            "temperature": sampling.temperature.unwrap_or(0.7),
        });

        if let Some(top_p) = sampling.top_p {
            body["top_p"] = serde_json::json!(top_p);
        }

        if !system_parts.is_empty() {
            body["system"] = serde_json::json!(system_parts.join("\n\n"));
        }

        if !sampling.stop_strings.is_empty() {
            body["stop_sequences"] = serde_json::json!(sampling.stop_strings);
        }

        Ok(req_builder.json(&body))
    }

    fn build_openai_compatible_request(
        client: &reqwest::Client,
        request: &ChatRequest,
        provider: &LlmProviderType,
        schema: Option<&crate::modules::structured_output::ResponseSchema>,
    ) -> Result<reqwest::RequestBuilder, String> {
        let mut req_builder = client
            .post(&request.endpoint_url)
            .header("content-type", "application/json");

        if let Some(key) = &request.api_key
            && !key.is_empty()
        {
            req_builder = req_builder.header("Authorization", format!("Bearer {}", key));
        }

        if *provider == LlmProviderType::OpenRouter {
            req_builder = req_builder
                .header(
                    "HTTP-Referer",
                    "https://github.com/SnowwhiteOakheart/OtakuSoul",
                )
                .header("X-Title", "OtakuSoul AI Platform");
        }

        let sampling = request.sampling.clone().unwrap_or_default();
        let default_model = provider.default_model().to_string();
        let model = request.model.clone().unwrap_or(default_model);

        // Local and unknown servers apply the model's own chat template; many of them (Qwen,
        // Gemma, Mistral, …) reject system messages anywhere but at the start, and Mistral's also
        // roles that don't alternate.
        let messages = if matches!(
            provider,
            LlmProviderType::LocalLlama | LlmProviderType::Custom
        ) {
            alternating_turns(&request.messages)
        } else {
            request.messages.clone()
        };

        let mut body = serde_json::json!({
            "model": model,
            "messages": messages.iter().map(openai_message).collect::<Vec<_>>(),
            "stream": true,
            "temperature": sampling.temperature.unwrap_or(0.7),
            "max_tokens": sampling.max_tokens.unwrap_or(2048),
        });

        if let Some(top_p) = sampling.top_p {
            body["top_p"] = serde_json::json!(top_p);
        }
        if let Some(min_p) = sampling.min_p {
            body["min_p"] = serde_json::json!(min_p);
        }
        if let Some(top_k) = sampling.top_k {
            body["top_k"] = serde_json::json!(top_k);
        }
        if let Some(fp) = sampling.frequency_penalty {
            body["frequency_penalty"] = serde_json::json!(fp);
        }
        if let Some(pp) = sampling.presence_penalty {
            body["presence_penalty"] = serde_json::json!(pp);
        }
        if let Some(rp) = sampling.repeat_penalty {
            body["repeat_penalty"] = serde_json::json!(rp);
        }

        // llama.cpp extensions (DRY, XTC, Dynatemp): only for servers that know them; cloud
        // APIs may reject unknown parameters.
        let llama_extensions = matches!(
            provider,
            LlmProviderType::LocalLlama | LlmProviderType::Custom
        );
        let sampling = if llama_extensions {
            sampling
        } else {
            crate::modules::inference::SamplingParams {
                dynatemp_range: None,
                dynatemp_exponent: None,
                dry_multiplier: None,
                dry_base: None,
                dry_allowed_length: None,
                dry_penalty_last_n: None,
                xtc_threshold: None,
                xtc_probability: None,
                ..sampling
            }
        };
        if let Some(d_range) = sampling.dynatemp_range {
            body["dynatemp_range"] = serde_json::json!(d_range);
        }
        if let Some(d_exp) = sampling.dynatemp_exponent {
            body["dynatemp_exponent"] = serde_json::json!(d_exp);
        }

        if let Some(dry_m) = sampling.dry_multiplier {
            body["dry_multiplier"] = serde_json::json!(dry_m);
        }
        if let Some(dry_b) = sampling.dry_base {
            body["dry_base"] = serde_json::json!(dry_b);
        }
        if let Some(dry_l) = sampling.dry_allowed_length {
            body["dry_allowed_length"] = serde_json::json!(dry_l);
        }
        if let Some(dry_n) = sampling.dry_penalty_last_n {
            body["dry_penalty_last_n"] = serde_json::json!(dry_n);
        }

        if let Some(xtc_t) = sampling.xtc_threshold {
            body["xtc_threshold"] = serde_json::json!(xtc_t);
        }
        if let Some(xtc_p) = sampling.xtc_probability {
            body["xtc_probability"] = serde_json::json!(xtc_p);
        }

        if !sampling.stop_strings.is_empty() {
            body["stop"] = serde_json::json!(sampling.stop_strings);
        }

        // Suppress reasoning if disabled for roleplay
        if !request.reasoning_mode.unwrap_or(false) {
            body["chat_template_kwargs"] = serde_json::json!({
                "enable_thinking": false
            });
            body["extra_body"] = serde_json::json!({
                "thinking": { "type": "disabled" },
                "thinking_budget_tokens": 0
            });
        }

        if let Some(format) = schema
            .and_then(|schema| crate::modules::structured_output::response_format(provider, schema))
        {
            body["response_format"] = format;
        }
        Ok(req_builder.json(&body))
    }
}

/// Fetch list of available models from OpenRouter
pub async fn fetch_openrouter_models(
    api_key: Option<&str>,
) -> Result<Vec<OpenRouterModelInfo>, String> {
    let client = reqwest::Client::new();
    let mut req = client.get("https://openrouter.ai/api/v1/models");
    if let Some(key) = api_key
        && !key.is_empty()
    {
        req = req.header("Authorization", format!("Bearer {}", key));
    }

    let res = req
        .send()
        .await
        .map_err(|e| crate::err!("backend.providers.openrouterFetch", error = e))?;

    if !res.status().is_success() {
        return Err(crate::err!(
            "backend.providers.openrouterStatus",
            status = res.status(),
            error = res.text().await.unwrap_or_default()
        ));
    }

    let val: serde_json::Value = res
        .json()
        .await
        .map_err(|e| crate::err!("backend.providers.openrouterParse", error = e))?;

    let mut models = Vec::new();
    if let Some(data) = val.get("data").and_then(|d| d.as_array()) {
        for m in data {
            if let Some(id) = m.get("id").and_then(|s| s.as_str()) {
                let name = m
                    .get("name")
                    .and_then(|s| s.as_str())
                    .unwrap_or(id)
                    .to_string();
                let context_length = m.get("context_length").and_then(|c| c.as_u64());
                let prompt_pricing = m
                    .pointer("/pricing/prompt")
                    .and_then(|p| p.as_str())
                    .map(|s| s.to_string());
                let completion_pricing = m
                    .pointer("/pricing/completion")
                    .and_then(|p| p.as_str())
                    .map(|s| s.to_string());

                models.push(OpenRouterModelInfo {
                    id: id.to_string(),
                    name,
                    context_length,
                    prompt_pricing,
                    completion_pricing,
                });
            }
        }
    }

    Ok(models)
}

/// Data URLs of the image attachments of a message.
fn image_urls(msg: &crate::modules::inference::ChatMessage) -> Vec<String> {
    msg.attachments
        .iter()
        .filter(|a| a.kind == "image")
        .filter_map(crate::modules::attachments::data_url)
        .collect()
}

/// Stands in for the user where a local history starts with the character (greeting, trimmed
/// history). Without words, so it doesn't pull the reply towards a language.
const OPENING_USER_TURN: &str = "...";

/// Brings a history into the order strict chat templates (Mistral) insist on: one system
/// message, then user and assistant in turn, starting with the user. Later system messages
/// (author's note, post-history instructions) become user turns, neighbours of the same role
/// are joined, and a history that starts with the character gets [`OPENING_USER_TURN`].
fn alternating_turns(
    messages: &[crate::modules::inference::ChatMessage],
) -> Vec<crate::modules::inference::ChatMessage> {
    let leading = messages.iter().take_while(|m| m.role == "system").count();
    let mut out = Vec::with_capacity(messages.len());
    if leading > 0 {
        out.push(crate::modules::inference::ChatMessage {
            role: "system".into(),
            content: messages[..leading]
                .iter()
                .map(|m| m.content.as_str())
                .collect::<Vec<_>>()
                .join("\n\n"),
            attachments: Vec::new(),
        });
    }
    if !messages.is_empty() && messages.get(leading).is_none_or(|m| m.role == "assistant") {
        out.push(crate::modules::inference::ChatMessage {
            role: "user".into(),
            content: OPENING_USER_TURN.into(),
            attachments: Vec::new(),
        });
    }
    for msg in &messages[leading..] {
        let role = if msg.role == "system" {
            "user"
        } else {
            msg.role.as_str()
        };
        match out.last_mut() {
            Some(last) if last.role == role => {
                if !msg.content.is_empty() {
                    if !last.content.is_empty() {
                        last.content.push_str("\n\n");
                    }
                    last.content.push_str(&msg.content);
                }
                last.attachments.extend(msg.attachments.iter().cloned());
            }
            _ => out.push(crate::modules::inference::ChatMessage {
                role: role.into(),
                ..msg.clone()
            }),
        }
    }
    out
}

/// OpenAI chat message; with images the content becomes a list of text and image parts.
fn openai_message(msg: &crate::modules::inference::ChatMessage) -> serde_json::Value {
    let images = image_urls(msg);
    if images.is_empty() {
        return serde_json::json!({ "role": msg.role, "content": msg.content });
    }
    let mut parts = vec![serde_json::json!({ "type": "text", "text": msg.content })];
    parts.extend(
        images
            .into_iter()
            .map(|url| serde_json::json!({ "type": "image_url", "image_url": { "url": url } })),
    );
    serde_json::json!({ "role": msg.role, "content": parts })
}

/// Anthropic content blocks: images first (as their docs recommend), then the text.
fn anthropic_blocks(msg: &crate::modules::inference::ChatMessage) -> Vec<serde_json::Value> {
    let mut blocks: Vec<serde_json::Value> = image_urls(msg)
        .into_iter()
        .filter_map(|url| {
            let (header, data) = url.strip_prefix("data:")?.split_once(";base64,")?;
            Some(serde_json::json!({
                "type": "image",
                "source": { "type": "base64", "media_type": header, "data": data },
            }))
        })
        .collect();
    // Anthropic does not allow empty text blocks.
    let text = if msg.content.trim().is_empty() {
        "..."
    } else {
        msg.content.as_str()
    };
    blocks.push(serde_json::json!({ "type": "text", "text": text }));
    blocks
}

/// Wireformat des Antwortstroms; Requestdetails bleiben im Provideradapter.
pub fn stream_format(provider: &LlmProviderType) -> otakusoul_stream::WireFormat {
    match provider {
        LlmProviderType::Anthropic => otakusoul_stream::WireFormat::Anthropic,
        _ => otakusoul_stream::WireFormat::OpenAi,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(role: &str, content: &str) -> crate::modules::inference::ChatMessage {
        crate::modules::inference::ChatMessage {
            role: role.into(),
            content: content.into(),
            attachments: Vec::new(),
        }
    }

    #[test]
    fn llama_samplers_go_only_to_servers_that_know_them() {
        let body = |provider: LlmProviderType, url: &str| -> serde_json::Value {
            let request = ChatRequest {
                endpoint_url: url.into(),
                api_key: None,
                model: None,
                messages: vec![msg("user", "Hi")],
                sampling: Some(crate::modules::inference::SamplingParams {
                    dry_multiplier: Some(0.8),
                    xtc_threshold: Some(0.1),
                    presence_penalty: Some(0.3),
                    ..Default::default()
                }),
                reasoning_mode: None,
                provider: Some(provider),
            };
            let built = ProviderRegistry::build_http_request(&reqwest::Client::new(), &request)
                .unwrap()
                .build()
                .unwrap();
            serde_json::from_slice(built.body().unwrap().as_bytes().unwrap()).unwrap()
        };
        let local = body(
            LlmProviderType::LocalLlama,
            "http://127.0.0.1:1/v1/chat/completions",
        );
        assert_eq!(local["dry_multiplier"], serde_json::json!(0.8f32));
        assert!(local.get("xtc_threshold").is_some());
        let cloud = body(
            LlmProviderType::OpenAi,
            "https://api.openai.com/v1/chat/completions",
        );
        assert!(cloud.get("dry_multiplier").is_none() && cloud.get("xtc_threshold").is_none());
        assert_eq!(cloud["presence_penalty"], serde_json::json!(0.3f32));
    }

    #[test]
    fn system_messages_only_at_the_start() {
        let out = alternating_turns(&[
            msg("system", "prompt"),
            msg("system", "lore"),
            msg("assistant", "Hallo!"),
            msg("system", "[Author's note]"),
            msg("user", "hi"),
            msg("system", "Nachspann"),
        ]);
        let pairs: Vec<(&str, &str)> = out
            .iter()
            .map(|m| (m.role.as_str(), m.content.as_str()))
            .collect();
        assert_eq!(
            pairs,
            vec![
                ("system", "prompt\n\nlore"),
                ("user", "..."),
                ("assistant", "Hallo!"),
                ("user", "[Author's note]\n\nhi\n\nNachspann"),
            ]
        );
    }

    /// Roles and texts of the messages in the JSON body that goes to the server.
    fn sent(
        provider: LlmProviderType,
        messages: Vec<crate::modules::inference::ChatMessage>,
    ) -> Vec<(String, String)> {
        let request = ChatRequest {
            endpoint_url: "http://127.0.0.1:1/v1/chat/completions".into(),
            api_key: None,
            model: None,
            messages,
            sampling: None,
            reasoning_mode: None,
            provider: Some(provider),
        };
        let built = ProviderRegistry::build_http_request(&reqwest::Client::new(), &request)
            .unwrap()
            .build()
            .unwrap();
        let body: serde_json::Value =
            serde_json::from_slice(built.body().unwrap().as_bytes().unwrap()).unwrap();
        body["messages"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| {
                (
                    m["role"].as_str().unwrap().to_string(),
                    m["content"].as_str().unwrap().to_string(),
                )
            })
            .collect()
    }

    fn pairs(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter()
            .map(|(role, text)| (role.to_string(), text.to_string()))
            .collect()
    }

    #[test]
    fn a_greeting_gets_a_user_turn_before_it() {
        let chat = || {
            vec![
                msg("system", "prompt"),
                msg("assistant", "Willkommen!"),
                msg("user", "Hi"),
            ]
        };
        for provider in [LlmProviderType::LocalLlama, LlmProviderType::Custom] {
            assert_eq!(
                sent(provider, chat()),
                pairs(&[
                    ("system", "prompt"),
                    ("user", "..."),
                    ("assistant", "Willkommen!"),
                    ("user", "Hi"),
                ])
            );
        }
        // Cloud APIs get the history as it is.
        assert_eq!(
            sent(LlmProviderType::OpenAi, chat()),
            pairs(&[
                ("system", "prompt"),
                ("assistant", "Willkommen!"),
                ("user", "Hi"),
            ])
        );
    }

    #[test]
    fn a_history_that_starts_with_the_user_stays_as_it_is() {
        let chat = vec![
            msg("system", "prompt"),
            msg("user", "Hi"),
            msg("assistant", "Hallo!"),
            msg("user", "Wie geht's?"),
        ];
        let expected: Vec<_> = chat
            .iter()
            .map(|m| (m.role.clone(), m.content.clone()))
            .collect();
        assert_eq!(sent(LlmProviderType::LocalLlama, chat), expected);
    }

    #[test]
    fn consecutive_replies_become_one_turn() {
        // A message the character wrote on its own follows its last reply; in a group chat the
        // lines of the others are user turns.
        assert_eq!(
            sent(
                LlmProviderType::LocalLlama,
                vec![
                    msg("system", "prompt"),
                    msg("assistant", "Hallo!"),
                    msg("assistant", "Bist Du noch da?"),
                    msg("user", "Ben: Ja."),
                    msg("user", "Mia: Ich auch."),
                    msg("assistant", "Schön."),
                    msg("system", "Setze fort."),
                ]
            ),
            pairs(&[
                ("system", "prompt"),
                ("user", "..."),
                ("assistant", "Hallo!\n\nBist Du noch da?"),
                ("user", "Ben: Ja.\n\nMia: Ich auch."),
                ("assistant", "Schön."),
                ("user", "Setze fort."),
            ])
        );
    }

    #[test]
    fn local_roles_always_alternate() {
        // The rule of strict templates (Mistral): after the optional system message every even
        // turn is the user's. Every mix of up to five messages.
        let roles = ["system", "user", "assistant"];
        for len in 1..=5u32 {
            for mut n in 0..3usize.pow(len) {
                let mut messages = Vec::new();
                for _ in 0..len {
                    messages.push(msg(roles[n % 3], "x"));
                    n /= 3;
                }
                let input: Vec<_> = messages.iter().map(|m| m.role.clone()).collect();
                let out = sent(LlmProviderType::LocalLlama, messages);
                let turns = &out[usize::from(out[0].0 == "system")..];
                assert!(!turns.is_empty(), "{input:?}");
                for (i, (role, _)) in turns.iter().enumerate() {
                    assert_eq!(role == "user", i % 2 == 0, "{input:?} -> {out:?}");
                }
            }
        }
    }

    #[test]
    fn test_detect_provider() {
        assert_eq!(
            ProviderRegistry::detect_provider("https://api.anthropic.com/v1/messages", None),
            LlmProviderType::Anthropic
        );
        assert_eq!(
            ProviderRegistry::detect_provider(
                "https://openrouter.ai/api/v1/chat/completions",
                None
            ),
            LlmProviderType::OpenRouter
        );
        assert_eq!(
            ProviderRegistry::detect_provider("http://127.0.0.1:48596/v1/chat/completions", None),
            LlmProviderType::LocalLlama
        );
        assert_eq!(
            ProviderRegistry::detect_provider("https://api.deepseek.com/chat/completions", None),
            LlmProviderType::DeepSeek
        );
    }

    #[test]
    fn test_parse_anthropic_sse() {
        let line = r#"data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hallo Hiroki!"}}"#;
        let delta = ProviderRegistry::parse_sse_line(line, &LlmProviderType::Anthropic);
        assert_eq!(delta.text.as_deref(), Some("Hallo Hiroki!"));
        assert!(!delta.is_done);

        let stop = r#"data: {"type":"message_stop"}"#;
        let delta_stop = ProviderRegistry::parse_sse_line(stop, &LlmProviderType::Anthropic);
        assert!(delta_stop.is_done);
    }

    #[test]
    fn test_parse_openai_sse() {
        let line = r#"data: {"choices":[{"delta":{"content":"Guten Morgen","reasoning_content":"Denke nach"}}]}"#;
        let delta = ProviderRegistry::parse_sse_line(line, &LlmProviderType::LocalLlama);
        assert_eq!(delta.text.as_deref(), Some("Guten Morgen"));
        assert_eq!(delta.thought.as_deref(), Some("Denke nach"));
        assert!(!delta.is_done);
    }
}
