//! Die Chat-Seite: Navigationsleiste, Avatar-Spalte, Trenner, Kopf, Nachrichtenliste, Eingabe.
//! Optisch an `ChatView.tsx` angelehnt; nur die sichtbaren Grundfunktionen sind umgesetzt.

use std::sync::Arc;
use std::time::Instant;

use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::prelude::*;
use gpui_kit::*;

use crate::avatar::{AvatarHandle, Emotion};
use crate::data::{self, Profile};
use crate::llm::{self, StreamEvent};

const BG: u32 = 0x05070d;
const PANEL: u32 = 0x0b0f1a;
const BORDER: u32 = 0x1c2433;
const TEXT: u32 = 0xe6ebf5;
const MUTED: u32 = 0x8b94a7;
const ACCENT: u32 = 0x22d3ee;
const USER_BUBBLE: u32 = 0x1f5fbf;
const BOT_BUBBLE: u32 = 0x0d121d;

#[derive(Clone)]
pub struct Msg {
    pub user: bool,
    pub text: SharedString,
}

pub struct ChatPage {
    profile: Profile,
    messages: Vec<Msg>,
    list: ListState,
    input: Entity<InputState>,
    streaming: bool,
    avatar: Option<AvatarHandle>,
    avatar_frame: Option<Arc<RenderImage>>,
    stale_frames: Vec<Arc<RenderImage>>,
    frames_shown: u64,
    first_paint_logged: bool,
    avatar_width: Pixels,
    stage_height: Pixels,
    dragging_splitter: bool,
    emotion: Emotion,
    pub started: Instant,
    _subs: Vec<Subscription>,
}

impl ChatPage {
    pub fn new(profile: Profile, started: Instant, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let messages: Vec<Msg> = profile
            .messages
            .iter()
            .filter(|m| m.role != "system")
            .map(|m| Msg { user: m.role == "user", text: m.content.clone().into() })
            .collect();
        let list = ListState::new(messages.len(), ListAlignment::Bottom, px(800.));
        list.set_follow_mode(FollowMode::Tail);

        let input = cx.new(|cx| InputState::new(window, cx).placeholder("Schreib etwas …"));
        let sub = cx.subscribe_in(&input, window, |this, _, ev: &InputEvent, window, cx| {
            if let InputEvent::PressEnter { shift: false, .. } = ev {
                this.send(window, cx);
            }
        });

        let avatar = profile.avatar_vrm.clone().filter(|_| std::env::var_os("NO_AVATAR").is_none()).and_then(|path| match AvatarHandle::spawn(path) {
            Ok(h) => Some(h),
            Err(e) => {
                eprintln!("Avatar: {e:#}");
                None
            }
        });

        let mut page = Self {
            profile,
            messages,
            list,
            input,
            streaming: false,
            avatar,
            avatar_frame: None,
            stale_frames: Vec::new(),
            frames_shown: 0,
            first_paint_logged: false,
            avatar_width: px(585.),
            stage_height: px(1100.),
            dragging_splitter: false,
            emotion: Emotion::Neutral,
            started,
            _subs: vec![sub],
        };
        page.pump_avatar_frames(window, cx);
        page
    }

    /// Holt fertige Avatar-Bilder vom Render-Thread. Das vorige Bild wird beim nächsten Zeichnen
    /// im Atlas freigegeben (dort gibt es das Fenster; beim Erzeugen der Ansicht noch nicht).
    fn pump_avatar_frames(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        let Some(frames) = self.avatar.as_ref().map(|a| a.frames.clone()) else { return };
        cx.spawn(async move |this, cx| {
            // Takt statt recv_async: unter gpui-fast kam dessen Wecken nicht an (mit gpui-pre ungeprüft).
            loop {
                cx.background_executor().timer(std::time::Duration::from_millis(16)).await;
                let frame = match frames.try_recv() {
                    Ok(f) => f,
                    Err(flume::TryRecvError::Empty) => continue,
                    Err(flume::TryRecvError::Disconnected) => break,
                };
                let alive = this.update(cx, |this, cx| {
                    if let Some(old) = this.avatar_frame.replace(frame) {
                        this.stale_frames.push(old);
                    }
                    this.frames_shown += 1;
                    cx.notify();
                });
                if alive.is_err() {
                    break;
                }
            }
        })
        .detach();
    }

    fn send(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.streaming {
            return;
        }
        let text = self.input.read(cx).value().trim().to_string();
        if text.is_empty() {
            return;
        }
        self.input.update(cx, |s, cx| s.set_value("", window, cx));

        let db = self.profile.db.clone();
        let chat_id = self.profile.chat_id.clone();
        let _ = db.add_chat_message(&chat_id, "user", &text, None, &[]);
        self.push(Msg { user: true, text: text.clone().into() });
        self.push(Msg { user: false, text: "".into() });
        self.streaming = true;
        self.set_emotion(Emotion::Thinking);

        let mut history = vec![("system".to_string(), data::system_prompt(&self.profile.character))];
        let tail = self.messages.len().saturating_sub(31);
        for m in &self.messages[tail..self.messages.len() - 1] {
            history.push((if m.user { "user" } else { "assistant" }.into(), m.text.to_string()));
        }
        let mut rx = llm::stream(self.profile.llama_port, history);
        cx.spawn_in(window, async move |this, cx| {
            let mut text = String::new();
            while let Some(ev) = rx.recv().await {
                let done = matches!(ev, StreamEvent::Done(_));
                match ev {
                    StreamEvent::Text(t) => text.push_str(&t),
                    StreamEvent::Done(Err(e)) if text.is_empty() => {
                        text = format!("⚠ Kein Modell erreichbar (llama-server auf Port läuft?): {e}")
                    }
                    StreamEvent::Done(_) => {}
                }
                let shown = text.clone();
                let ok = this.update(cx, |this, cx| {
                    let last = this.messages.len() - 1;
                    this.messages[last].text = shown.into();
                    this.list.splice(last..last + 1, 1);
                    if done {
                        this.streaming = false;
                        this.set_emotion(Emotion::Happy);
                        if !text.starts_with('⚠') {
                            let _ = db.add_chat_message(&chat_id, "assistant", &text, None, &[]);
                        }
                    }
                    cx.notify();
                });
                if ok.is_err() || done {
                    break;
                }
            }
        })
        .detach();
        cx.notify();
    }

    fn push(&mut self, m: Msg) {
        let n = self.messages.len();
        self.messages.push(m);
        self.list.splice(n..n, 1);
    }

    fn set_emotion(&mut self, e: Emotion) {
        self.emotion = e;
        if let Some(a) = &self.avatar {
            a.set_emotion(e);
            a.set_talking(self.streaming);
        }
    }

    fn render_message(&self, ix: usize) -> AnyElement {
        let m = &self.messages[ix];
        let name = self.profile.character.card.data.name.clone();
        let bubble = div()
            .max_w(relative(0.82))
            .px_4()
            .py_3()
            .rounded_xl()
            .text_size(px(16.))
            .line_height(px(26.))
            .text_color(rgb(TEXT))
            .child(if m.text.is_empty() { SharedString::from("…") } else { m.text.clone() });
        let row = div().w_full().flex().flex_col().px_4().pt_5();
        if m.user {
            row.items_end()
                .child(
                    div().flex().items_center().gap_2().mb_2()
                        .child(div().size_6().rounded_full().bg(rgb(0x3a4256)))
                        .child(div().text_sm().text_color(rgb(MUTED)).child("Du")),
                )
                .child(bubble.bg(rgb(USER_BUBBLE)).shadow(vec![glow(ACCENT, 0.25)]))
                .into_any_element()
        } else {
            row.items_start()
                .child(div().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(rgb(0xb7c0d3)).mb_2().child(name))
                .child(bubble.bg(rgb(BOT_BUBBLE)).border_1().border_color(rgb(BORDER)))
                .into_any_element()
        }
    }

    fn nav_rail(&self) -> impl IntoElement {
        let icons = ["house", "message-square", "dices", "gamepad-2", "bot", "", "users", "user", "book-open", "compass", "music", "images"];
        div()
            .w(px(94.))
            .h_full()
            .flex()
            .flex_col()
            .items_center()
            .gap_3()
            .py_5()
            .bg(rgb(0x070a12))
            .border_r_1()
            .border_color(rgb(BORDER))
            .child(div().size(px(52.)).rounded_xl().bg(rgb(0x6d28d9)).mb_6())
            .children(icons.iter().enumerate().map(|(i, name)| {
                if name.is_empty() {
                    return div().w(px(36.)).h(px(1.)).bg(rgb(BORDER)).my_2().into_any_element();
                }
                let active = i == 1;
                div()
                    .id(("nav", i))
                    .size(px(58.))
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded_xl()
                    .when(active, |d| d.border_2().border_color(rgb(ACCENT)).bg(rgb(0x0c1f2b)))
                    .hover(|d| d.bg(rgb(0x111827)))
                    .child(icon(name, if active { ACCENT } else { 0xc7cede }, 24.))
                    .into_any_element()
            }))
            .child(div().flex_1())
            .child(icon("settings", 0xc7cede, 24.))
    }

    fn top_bar(&self) -> impl IntoElement {
        div()
            .h(px(80.))
            .w_full()
            .flex()
            .items_center()
            .justify_end()
            .gap_3()
            .px_5()
            .child(
                pill().border_color(rgb(0x14532d)).text_color(rgb(0x4ade80))
                    .child(div().size_2().rounded_full().bg(rgb(0x22c55e)))
                    .child("Server läuft"),
            )
            .child(pill().child(div().size_7().rounded_full().bg(rgb(0x3a4256))).child("Du"))
            .children(["list-checks", "command", "sparkles", "circle-question-mark", "info"].map(|n| {
                div().size(px(40.)).rounded_lg().border_1().border_color(rgb(BORDER)).flex().items_center().justify_center()
                    .child(icon(n, 0xc7cede, 18.))
            }))
    }

    fn avatar_column(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let data = &self.profile.character.card.data;
        let stage = div().absolute().inset_0().flex().items_end().justify_center();
        let stage = match &self.avatar_frame {
            Some(frame) => stage.child(img(ImageSource::Render(frame.clone())).w(self.avatar_width).h(self.stage_height).object_fit(ObjectFit::Fill)),
            None => stage.child(div().m_auto().text_color(rgb(MUTED)).child(if self.avatar.is_some() { "Avatar lädt …" } else { "Kein VRM gefunden" })),
        };
        let emotions = [(Emotion::Happy, "sun"), (Emotion::Sad, "cloud-rain"), (Emotion::Angry, "flame"), (Emotion::Surprised, "zap")];
        div()
            .relative()
            .w(self.avatar_width)
            .h_full()
            .overflow_hidden()
            .bg(linear_gradient(180., linear_color_stop(rgb(0x0b1220), 0.), linear_color_stop(rgb(BG), 1.)))
            .child(stage)
            // Alles hier liegt nativ ÜBER dem 3D-Bild: das ging mit einer Webview nicht.
            .child(
                div().absolute().top_4().right_4().flex().gap_2()
                    .child(pill().border_color(rgb(0x155e75)).text_color(rgb(ACCENT))
                        .child(div().size_2().rounded_full().bg(rgb(ACCENT))).child(self.emotion.label()).child(icon("chevron-down", MUTED, 14.)))
                    .child(pill().text_color(rgb(MUTED)).child(icon("box", MUTED, 14.)).child("3D")),
            )
            .child(
                div().absolute().bottom_4().left_5().right_5().p_5().rounded_2xl()
                    .bg(rgba(0x0b0f1acc)).border_1().border_color(rgba(0xffffff1f))
                    .child(div().text_size(px(26.)).font_weight(FontWeight::BOLD).text_color(rgb(0xffffff)).child(data.name.clone()))
                    .child(div().text_sm().text_color(rgb(0xb7c0d3)).child("Virtuelle Sängerin im Tonstudio"))
                    .child(div().mt_2().text_sm().text_color(rgb(MUTED)).line_clamp(3).child(data.personality.clone()))
                    .child(
                        div().mt_3().flex().items_center().gap_3()
                            .child(icon("heart", 0x8b5cf6, 18.))
                            .child(div().flex_1().h_2().rounded_full().bg(rgb(0x1e2433)).child(div().w(relative(0.45)).h_full().rounded_full().bg(rgb(0x6366f1))))
                            .children(emotions.into_iter().enumerate().map(|(i, (e, n))| {
                                div().id(("emo", i)).size_8().rounded_full().flex().items_center().justify_center()
                                    .when(self.emotion == e, |d| d.bg(rgb(0x16a34a)))
                                    .hover(|d| d.bg(rgb(0x1f2937)))
                                    .child(icon(n, 0xc7cede, 16.))
                                    .on_click(cx.listener(move |this, _, _, cx| { this.set_emotion(e); cx.notify(); }))
                            }))
                            .child(div().text_sm().text_color(rgb(MUTED)).child("45")),
                    ),
            )
    }

    fn header(&self) -> impl IntoElement {
        let data = &self.profile.character.card.data;
        div()
            .flex()
            .items_center()
            .gap_4()
            .px_6()
            .py_4()
            .child(div().size(px(62.)).rounded_full().bg(rgb(0x155e75)).border_2().border_color(rgb(ACCENT)))
            .child(
                div().flex_1().flex().flex_col()
                    .child(div().flex().items_center().gap_2().text_size(px(26.)).font_weight(FontWeight::BOLD).text_color(rgb(0xffffff))
                        .child(data.name.clone()).child(icon("chevron-down", MUTED, 18.)))
                    .child(div().text_sm().text_color(rgb(MUTED)).child("Virtuelle Sängerin im Tonstudio")),
            )
            .child(pill().child(icon("message-square", TEXT, 16.)).child("Neuer Chat"))
            .child(pill().child(icon("heart", 0x8b5cf6, 16.)).child(format!("45 % · {}", self.emotion.label())))
            .child(pill().child(icon("brain", TEXT, 16.)).child("Gedächtnis"))
            .child(div().size(px(44.)).rounded_full().border_1().border_color(rgb(BORDER)).flex().items_center().justify_center().child(icon("volume-2", TEXT, 18.)))
            .child(div().size(px(44.)).rounded_full().border_1().border_color(rgb(BORDER)).flex().items_center().justify_center().child(icon("ellipsis", TEXT, 18.)))
    }

    fn composer(&self, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .mx_4()
            .mb_4()
            .p_3()
            .flex()
            .items_center()
            .gap_3()
            .rounded_2xl()
            .bg(rgb(PANEL))
            .border_1()
            .border_color(rgb(0x155e75))
            .shadow(vec![glow(ACCENT, 0.18)])
            .child(round_button("plus", 0x111827, TEXT))
            .child(div().flex_1().child(Input::new(&self.input).appearance(false).text_size(px(17.))))
            .child(
                div().id("send").on_click(cx.listener(|this, _, window, cx| this.send(window, cx)))
                    .child(round_button(if self.streaming { "loader" } else { "send" }, 0x2563eb, 0xffffff)),
            )
            .child(round_button("mic", 0x111827, TEXT))
            .child(round_button("phone", 0x111827, TEXT))
    }
}

impl Render for ChatPage {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let entity = cx.entity().downgrade();
        let messages = list(self.list.clone(), move |ix, _window, cx| {
            entity.upgrade().map(|e| e.read(cx).render_message(ix)).unwrap_or_else(|| div().into_any_element())
        })
        .size_full();

        for old in self.stale_frames.drain(..) {
            window.drop_image(old).ok();
        }
        if !self.first_paint_logged {
            self.first_paint_logged = true;
            eprintln!("Erstes Zeichnen nach {:?}", self.started.elapsed());
        }
        if self.frames_shown == 1 {
            eprintln!("Erstes Avatarbild nach {:?}", self.started.elapsed());
        }
        self.stage_height = window.viewport_size().height - px(80.);
        if let Some(a) = &self.avatar {
            a.set_viewport(self.avatar_width.as_f32(), self.stage_height.as_f32(), window.scale_factor());
        }

        div()
            .size_full()
            .flex()
            .bg(rgb(BG))
            .text_color(rgb(TEXT))
            .font_family("Segoe UI")
            .on_mouse_move(cx.listener(|this, ev: &MouseMoveEvent, _, cx| {
                if this.dragging_splitter {
                    this.avatar_width = (ev.position.x - px(94.)).clamp(px(320.), px(900.));
                    cx.notify();
                }
            }))
            .on_mouse_up(MouseButton::Left, cx.listener(|this, _, _, _| this.dragging_splitter = false))
            .child(self.nav_rail())
            .child(
                div().flex_1().h_full().flex().flex_col()
                    .child(self.top_bar())
                    .child(
                        div().flex_1().min_h_0().flex()
                            .child(self.avatar_column(cx))
                            .child(
                                div().id("splitter").w(px(6.)).h_full().cursor_col_resize().bg(rgb(BORDER))
                                    .hover(|d| d.bg(rgb(ACCENT)))
                                    .on_mouse_down(MouseButton::Left, cx.listener(|this, _, _, _| this.dragging_splitter = true)),
                            )
                            .child(
                                div().flex_1().min_w_0().h_full().overflow_hidden().flex().flex_col()
                                    .child(self.header())
                                    .child(div().flex_1().min_h_0().child(messages))
                                    .child(self.composer(cx)),
                            ),
                    ),
            )
    }
}

fn icon(name: &str, color: u32, size: f32) -> Svg {
    svg().path(SharedString::from(format!("icons/{name}.svg"))).size(px(size)).text_color(rgb(color))
}

fn pill() -> Div {
    div()
        .flex()
        .items_center()
        .gap_2()
        .h(px(40.))
        .px_4()
        .rounded_full()
        .border_1()
        .border_color(rgb(BORDER))
        .bg(rgb(PANEL))
        .text_size(px(15.))
        .font_weight(FontWeight::SEMIBOLD)
}

fn round_button(name: &str, bg: u32, fg: u32) -> Div {
    div().size(px(52.)).rounded_xl().bg(rgb(bg)).flex().items_center().justify_center().child(icon(name, fg, 22.))
}

fn glow(color: u32, alpha: f32) -> BoxShadow {
    let mut c: Hsla = rgb(color).into();
    c.a = alpha;
    BoxShadow { color: c, offset: point(px(0.), px(0.)), blur_radius: px(18.), spread_radius: px(0.), inset: false }
}
