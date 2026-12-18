//! Antworten streamen: `InferenceClient::stream_text` aus dem Backend, aufgerufen wie eine
//! normale Rust-Funktion. Die Stücke laufen über einen Kanal in die GPUI-Oberfläche.

use std::sync::OnceLock;

use otakusoul_lib::modules::inference::{ChatMessage, ChatRequest, InferenceClient};
use otakusoul_lib::modules::providers::LlmProviderType;
use tokio::sync::mpsc;

pub enum StreamEvent {
    Text(String),
    Done(Result<String, String>),
}

fn runtime() -> &'static tokio::runtime::Runtime {
    static RT: OnceLock<tokio::runtime::Runtime> = OnceLock::new();
    RT.get_or_init(|| {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .expect("tokio")
    })
}

pub fn stream(port: u16, messages: Vec<(String, String)>) -> mpsc::UnboundedReceiver<StreamEvent> {
    let (tx, rx) = mpsc::unbounded_channel();
    runtime().spawn(async move {
        let client = InferenceClient::new();
        let request = ChatRequest {
            endpoint_url: format!("http://127.0.0.1:{port}/v1/chat/completions"),
            api_key: None,
            model: None,
            messages: messages
                .into_iter()
                .map(|(role, content)| ChatMessage { role, content, attachments: Vec::new() })
                .collect(),
            sampling: None,
            reasoning_mode: Some(false),
            provider: Some(LlmProviderType::LocalLlama),
        };
        let chunk_tx = tx.clone();
        let result = client
            .stream_text(request, move |text| {
                let _ = chunk_tx.send(StreamEvent::Text(text.to_owned()));
            })
            .await;
        let _ = tx.send(StreamEvent::Done(result));
    });
    rx
}
