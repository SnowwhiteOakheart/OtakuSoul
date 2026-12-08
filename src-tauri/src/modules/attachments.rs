//! Files attached to chat messages, stored under `attachments/<chat_id>/` in the data folder.
//! Images go to the model as image blocks (vision models); text and PDF files are extracted
//! once and go along as text.

use crate::modules::paths::base_dirs;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use ts_rs::TS;

/// Longest side of a stored image; larger photos only cost tokens and upload time.
const MAX_IMAGE_SIDE: u32 = 1568;
/// Text sent per attachment; the rest is cut off with a note.
const MAX_TEXT_CHARS: usize = 30_000;
/// Longest side of a look at the screen sent to the model (enough to read what is open).
const SCREEN_SIDE: u32 = 1280;
/// Largest file accepted before decoding.
const MAX_FILE_BYTES: usize = 25 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Attachment {
    pub id: String,
    /// `image` or `text`.
    pub kind: String,
    /// Original file name, shown in the chat.
    pub name: String,
    pub mime: String,
    /// Stored file relative to the attachments folder (`<chat_id>/<id>.<ext>`).
    pub file: String,
    /// Extracted text of text/PDF attachments.
    #[serde(default)]
    pub text: Option<String>,
    /// The text was longer than what is sent.
    #[serde(default)]
    pub truncated: bool,
}

pub fn root() -> PathBuf {
    base_dirs().1.join("attachments")
}

fn safe_segment(value: &str) -> String {
    value
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
        .collect()
}

fn extension(name: &str) -> String {
    name.rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .unwrap_or_default()
}

fn image_mime(ext: &str) -> Option<&'static str> {
    match ext {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        _ => None,
    }
}

fn truncate(text: &str) -> (String, bool) {
    let text = text.trim();
    match text.char_indices().nth(MAX_TEXT_CHARS) {
        Some((cut, _)) => (text[..cut].to_string(), true),
        None => (text.to_string(), false),
    }
}

/// Stores `bytes` for a message of `chat_id`. Images are scaled down and saved as PNG/JPEG,
/// PDFs and text files are reduced to their text.
pub fn save(chat_id: &str, name: &str, bytes: &[u8]) -> Result<Attachment, String> {
    if bytes.len() > MAX_FILE_BYTES {
        return Err(crate::err!("backend.attachment.tooLarge", name = name));
    }
    let chat = safe_segment(chat_id);
    if chat.is_empty() {
        return Err(crate::err!("backend.chat.notFound"));
    }
    let id = format!(
        "att_{}_{:08x}",
        chrono::Utc::now().timestamp(),
        rand::random::<u32>()
    );
    let ext = extension(name);
    let dir = root().join(&chat);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    if image_mime(&ext).is_some() || bytes.starts_with(b"\x89PNG") || bytes.starts_with(b"\xff\xd8")
    {
        let image = image::load_from_memory(bytes)
            .map_err(|e| crate::err!("backend.attachment.unreadable", name = name, error = e))?;
        let image = if image.width().max(image.height()) > MAX_IMAGE_SIDE {
            image.resize(
                MAX_IMAGE_SIDE,
                MAX_IMAGE_SIDE,
                image::imageops::FilterType::Lanczos3,
            )
        } else {
            image
        };
        // Photos as JPEG, everything with transparency as PNG.
        let (format, out_ext, mime) = if image.color().has_alpha() {
            (image::ImageFormat::Png, "png", "image/png")
        } else {
            (image::ImageFormat::Jpeg, "jpg", "image/jpeg")
        };
        let file = format!("{chat}/{id}.{out_ext}");
        let image = if format == image::ImageFormat::Jpeg {
            image::DynamicImage::ImageRgb8(image.to_rgb8())
        } else {
            image
        };
        image
            .save_with_format(root().join(&file), format)
            .map_err(|e| e.to_string())?;
        return Ok(Attachment {
            id,
            kind: "image".into(),
            name: name.to_string(),
            mime: mime.into(),
            file,
            text: None,
            truncated: false,
        });
    }

    let text = if ext == "pdf" || bytes.starts_with(b"%PDF") {
        // pdf-extract panics on some unusual fonts; treat that like an unreadable file.
        let bytes = bytes.to_vec();
        std::panic::catch_unwind(move || pdf_extract::extract_text_from_mem(&bytes))
            .map_err(|_| crate::err!("backend.attachment.unreadable", name = name, error = "PDF"))?
            .map_err(|e| crate::err!("backend.attachment.unreadable", name = name, error = e))?
    } else {
        String::from_utf8(bytes.to_vec())
            .map_err(|_| crate::err!("backend.attachment.unsupported", name = name))?
    };
    if text.trim().is_empty() {
        return Err(crate::err!("backend.attachment.empty", name = name));
    }
    let (text, truncated) = truncate(&text);
    let file = format!("{chat}/{id}.txt");
    fs::write(root().join(&file), &text).map_err(|e| e.to_string())?;
    Ok(Attachment {
        id,
        kind: "text".into(),
        name: name.to_string(),
        mime: if ext == "pdf" {
            "application/pdf"
        } else {
            "text/plain"
        }
        .into(),
        file,
        text: Some(text),
        truncated,
    })
}

/// Path of a stored attachment; `None` if `file` points outside the attachments folder.
pub fn path_of(file: &str) -> Option<PathBuf> {
    let (chat, name) = file.split_once('/')?;
    if safe_segment(chat) != chat || name.contains(['/', '\\']) || name.starts_with('.') {
        return None;
    }
    Some(root().join(chat).join(name))
}

/// An image kept only in memory (the pet's look at the screen): scaled down to `SCREEN_SIDE`,
/// as JPEG, with its `data:` URL as `file`. Nothing is written; `path_of` never resolves it.
pub fn inline_image(name: &str, bytes: &[u8]) -> Result<Attachment, String> {
    let image = image::load_from_memory(bytes)
        .map_err(|e| crate::err!("backend.attachment.unreadable", name = name, error = e))?;
    let image = if image.width().max(image.height()) > SCREEN_SIDE {
        image.resize(
            SCREEN_SIDE,
            SCREEN_SIDE,
            image::imageops::FilterType::Triangle,
        )
    } else {
        image
    };
    let mut jpeg = Vec::new();
    image::DynamicImage::ImageRgb8(image.to_rgb8())
        .write_to(
            &mut std::io::Cursor::new(&mut jpeg),
            image::ImageFormat::Jpeg,
        )
        .map_err(|e| e.to_string())?;
    Ok(Attachment {
        id: "inline".into(),
        kind: "image".into(),
        name: name.to_string(),
        mime: "image/jpeg".into(),
        file: format!(
            "data:image/jpeg;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(jpeg)
        ),
        text: None,
        truncated: false,
    })
}

/// `data:` URL of an image attachment, for the model and for showing it in the chat.
pub fn data_url(attachment: &Attachment) -> Option<String> {
    // Kept in memory only (`inline_image`).
    if attachment.file.starts_with("data:image/") {
        return Some(attachment.file.clone());
    }
    let bytes = fs::read(path_of(&attachment.file)?).ok()?;
    Some(format!(
        "data:{};base64,{}",
        attachment.mime,
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

/// Text attachments as they are appended to the message text.
pub fn text_block(attachment: &Attachment) -> Option<String> {
    let text = attachment.text.as_deref()?;
    let note = if attachment.truncated {
        "\n[… truncated]"
    } else {
        ""
    };
    Some(format!(
        "[Attached file: {}]\n```\n{}{}\n```",
        attachment.name, text, note
    ))
}

/// Images stay as images only in this many of the latest messages that have some; older ones
/// become a short note, so a long chat doesn't resend every photo each turn.
const IMAGE_MESSAGES_SENT: usize = 3;

/// Turns attachments into what the model gets: text files are appended to the message text,
/// images stay as attachments when the model can see them (`vision`) and recent enough,
/// otherwise they become a note in the text. Pictures a character sent (a selfie) are always a
/// note: the APIs take images only from the user.
pub fn prepare(messages: &mut [crate::modules::inference::ChatMessage], vision: bool) {
    let mut image_messages = 0usize;
    for msg in messages.iter_mut().rev() {
        if msg.attachments.is_empty() {
            continue;
        }
        let from_user = msg.role == "user";
        let keep_images =
            vision && from_user && msg.attachments.iter().any(|a| a.kind == "image") && {
                image_messages += 1;
                image_messages <= IMAGE_MESSAGES_SENT
            };
        let mut extra = Vec::new();
        msg.attachments.retain(|a| {
            if a.kind == "image" {
                if !from_user {
                    extra.push(format!("[Picture sent: {}]", a.name));
                } else if !keep_images {
                    extra.push(format!("[Image attached: {} (not shown to you)]", a.name));
                }
                keep_images
            } else {
                extra.extend(text_block(a));
                false
            }
        });
        if !extra.is_empty() {
            let text = msg.content.trim();
            msg.content = if text.is_empty() {
                extra.join("\n\n")
            } else {
                format!("{text}\n\n{}", extra.join("\n\n"))
            };
        }
    }
}

/// Deletes all attachments of a chat.
/// Copy of `attachment` stored under another chat (a chat continued as a new one), so it
/// survives when the original chat is deleted. A missing file keeps the reference as it is.
pub fn copy_to_chat(attachment: &Attachment, chat_id: &str) -> Attachment {
    let chat = safe_segment(chat_id);
    let (Some(source), Some(name)) = (
        path_of(&attachment.file),
        attachment.file.split_once('/').map(|(_, n)| n),
    ) else {
        return attachment.clone();
    };
    let target = root().join(&chat).join(name);
    if fs::create_dir_all(root().join(&chat)).is_err() || fs::copy(&source, &target).is_err() {
        return attachment.clone();
    }
    Attachment {
        file: format!("{chat}/{name}"),
        ..attachment.clone()
    }
}

/// Files younger than this may belong to a message that is being sent right now.
const ORPHAN_MIN_AGE: Duration = Duration::from_secs(60 * 60);

/// Removes attachment files no message refers to (a send that failed or was stopped after
/// the upload) and folders of chats that no longer exist. `files` are the stored
/// `chat/file` references, `chats` the existing chat ids. Returns the number removed.
pub fn remove_orphans(files: &HashSet<String>, chats: &HashSet<String>) -> usize {
    remove_orphans_in(&root(), files, chats, ORPHAN_MIN_AGE)
}

fn remove_orphans_in(
    root: &Path,
    files: &HashSet<String>,
    chats: &HashSet<String>,
    min_age: Duration,
) -> usize {
    let old_enough = |path: &Path| {
        fs::metadata(path)
            .and_then(|meta| meta.modified())
            .ok()
            .and_then(|modified| modified.elapsed().ok())
            .is_some_and(|age| age >= min_age)
    };
    let Ok(entries) = fs::read_dir(root) else {
        return 0;
    };
    let mut removed = 0;
    for dir in entries.flatten().map(|entry| entry.path()) {
        let Some(chat) = dir.file_name().and_then(|n| n.to_str()).map(str::to_string) else {
            continue;
        };
        if !dir.is_dir() {
            continue;
        }
        let Ok(children) = fs::read_dir(&dir) else {
            continue;
        };
        let known_chat = chats.contains(&chat);
        for file in children.flatten().map(|entry| entry.path()) {
            let Some(name) = file.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let referenced = known_chat && files.contains(&format!("{chat}/{name}"));
            if !referenced && file.is_file() && old_enough(&file) && fs::remove_file(&file).is_ok()
            {
                removed += 1;
            }
        }
        // Only empty folders go; `remove_dir` keeps one that still holds files.
        let _ = fs::remove_dir(&dir);
    }
    removed
}

pub fn remove_chat(chat_id: &str) {
    let chat = safe_segment(chat_id);
    if !chat.is_empty() {
        let _ = fs::remove_dir_all(root().join(chat));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::inference::ChatMessage;

    fn pdf_fixture(pages: &[&[u8]], unicode: bool) -> Vec<u8> {
        use pdf_extract::{
            Document, Object, Stream,
            content::{Content, Operation},
            dictionary,
        };
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let mut font = dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica", "Encoding" => "WinAnsiEncoding"
        };
        if unicode {
            let cmap = b"/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /TestUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n3 beginbfchar\n<41> <65E5>\n<42> <672C>\n<43> <8A9E>\nendbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
            let cmap_id = doc.add_object(Stream::new(dictionary! {}, cmap.to_vec()));
            font.set("ToUnicode", cmap_id);
        }
        let font_id = doc.add_object(font);
        let mut kids = Vec::<Object>::new();
        for text in pages {
            let content = Content {
                operations: vec![
                    Operation::new("BT", vec![]),
                    Operation::new("Tf", vec![Object::Name(b"F1".to_vec()), 12.into()]),
                    Operation::new("Td", vec![72.into(), 700.into()]),
                    Operation::new(
                        "Tj",
                        vec![Object::String(
                            text.to_vec(),
                            pdf_extract::StringFormat::Literal,
                        )],
                    ),
                    Operation::new("ET", vec![]),
                ],
            }
            .encode()
            .unwrap();
            let content_id = doc.add_object(Stream::new(dictionary! {}, content));
            let page = doc.add_object(
                dictionary! { "Type" => "Page", "Parent" => pages_id, "Contents" => content_id },
            );
            kids.push(page.into());
        }
        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages", "Count" => kids.len() as i64, "Kids" => kids,
                "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
                "Resources" => dictionary! { "Font" => dictionary! { "F1" => font_id } }
            }),
        );
        let catalog = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        doc.trailer.set("Root", catalog);
        doc.compress();
        let mut bytes = Vec::new();
        doc.save_to(&mut bytes).unwrap();
        bytes
    }

    fn save_pdf_fixture(name: &str, bytes: &[u8]) {
        if let Some(dir) = std::env::var_os("OTAKUSOUL_PDF_TEST_OUTPUT") {
            let dir = PathBuf::from(dir);
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join(name), bytes).unwrap();
        }
    }

    #[test]
    fn pdf_extracts_compressed_pages_and_winansi_in_order() {
        let bytes = pdf_fixture(&[b"Gr\xfc\xdfe aus K\xf6ln", b"Zweite Seite"], false);
        let text = pdf_extract::extract_text_from_mem(&bytes).unwrap();
        assert!(text.contains("Grüße aus Köln"), "{text:?}");
        assert!(text.find("Grüße").unwrap() < text.find("Zweite Seite").unwrap());
        save_pdf_fixture("mehrseitig.pdf", &bytes);
    }

    #[test]
    fn pdf_extracts_unicode_font_mapping() {
        let bytes = pdf_fixture(&[b"ABC"], true);
        let text = pdf_extract::extract_text_from_mem(&bytes).unwrap();
        assert!(text.contains("日本語"), "{text:?}");
        save_pdf_fixture("unicode.pdf", &bytes);
    }

    #[test]
    fn pdf_rejects_corrupt_input_and_keeps_image_only_documents_empty() {
        let result = std::panic::catch_unwind(|| pdf_extract::extract_text_from_mem(b"not a PDF"));
        assert!(result.unwrap().is_err());
        let empty = pdf_fixture(&[b""], false);
        assert!(
            pdf_extract::extract_text_from_mem(&empty)
                .unwrap()
                .trim()
                .is_empty()
        );
        save_pdf_fixture("ohne-text.pdf", &empty);
    }

    #[test]
    fn orphan_cleanup_keeps_referenced_and_recent_files() {
        let root =
            std::env::temp_dir().join(format!("otakusoul-attachments-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for (dir, file) in [
            ("chat_a", "used.png"),
            ("chat_a", "stray.png"),
            ("chat_gone", "old.png"),
        ] {
            fs::create_dir_all(root.join(dir)).unwrap();
            fs::write(root.join(dir).join(file), b"x").unwrap();
        }
        let files: HashSet<String> = ["chat_a/used.png".to_string()].into();
        let chats: HashSet<String> = ["chat_a".to_string()].into();

        // Recent files may belong to a message being sent: nothing goes.
        assert_eq!(
            remove_orphans_in(&root, &files, &chats, Duration::from_secs(3600)),
            0
        );
        assert!(root.join("chat_a/stray.png").exists());

        assert_eq!(remove_orphans_in(&root, &files, &chats, Duration::ZERO), 2);
        assert!(root.join("chat_a/used.png").exists());
        assert!(!root.join("chat_a/stray.png").exists());
        assert!(!root.join("chat_gone").exists());
        let _ = fs::remove_dir_all(&root);
    }

    fn attachment(kind: &str, name: &str) -> Attachment {
        Attachment {
            id: name.into(),
            kind: kind.into(),
            name: name.into(),
            mime: "image/png".into(),
            file: format!("c/{name}"),
            text: (kind == "text").then(|| "Inhalt".to_string()),
            truncated: false,
        }
    }

    fn with(attachments: Vec<Attachment>) -> ChatMessage {
        ChatMessage {
            role: "user".into(),
            content: "Schau mal".into(),
            attachments,
        }
    }

    #[test]
    fn prepares_attachments_for_the_model() {
        let mut messages: Vec<ChatMessage> = (0..5)
            .map(|i| with(vec![attachment("image", &format!("bild{i}.png"))]))
            .collect();
        messages.push(with(vec![attachment("text", "notiz.txt")]));
        prepare(&mut messages, true);
        // Text goes into the message, only the last three images stay images.
        assert!(messages[5].attachments.is_empty());
        assert!(
            messages[5]
                .content
                .contains("[Attached file: notiz.txt]\n```\nInhalt\n```")
        );
        assert_eq!(
            messages
                .iter()
                .filter(|m| !m.attachments.is_empty())
                .count(),
            3
        );
        assert!(
            messages[0]
                .content
                .ends_with("[Image attached: bild0.png (not shown to you)]")
        );

        let mut blind = vec![with(vec![attachment("image", "foto.jpg")])];
        prepare(&mut blind, false);
        assert!(blind[0].attachments.is_empty());
        assert!(blind[0].content.contains("foto.jpg"));
    }

    #[test]
    fn pictures_a_character_sent_are_only_named() {
        let mut selfie = with(vec![attachment("image", "Selfie.png")]);
        selfie.role = "assistant".into();
        selfie.content = String::new();
        let mut messages = vec![selfie];
        prepare(&mut messages, true);
        assert!(messages[0].attachments.is_empty());
        assert_eq!(messages[0].content, "[Picture sent: Selfie.png]");
    }

    #[test]
    fn rejects_paths_outside_the_folder() {
        assert!(path_of("chat_1/att_1.png").is_some());
        assert!(path_of("../secret/att.png").is_none());
        assert!(path_of("chat_1/../../x").is_none());
        assert!(path_of("chat_1/.hidden").is_none());
        assert!(path_of("noslash").is_none());
    }

    #[test]
    fn truncates_long_text_on_a_char_boundary() {
        let long = "ä".repeat(MAX_TEXT_CHARS + 5);
        let (text, cut) = truncate(&long);
        assert!(cut);
        assert_eq!(text.chars().count(), MAX_TEXT_CHARS);
        assert_eq!(truncate("kurz"), ("kurz".to_string(), false));
    }

    #[test]
    fn formats_text_attachments() {
        let a = Attachment {
            id: "a".into(),
            kind: "text".into(),
            name: "notes.md".into(),
            mime: "text/plain".into(),
            file: "c/a.txt".into(),
            text: Some("Hallo".into()),
            truncated: true,
        };
        assert_eq!(
            text_block(&a).unwrap(),
            "[Attached file: notes.md]\n```\nHallo\n[… truncated]\n```"
        );
    }

    #[test]
    fn a_look_at_the_screen_stays_in_memory_and_is_scaled_down() {
        let big = image::DynamicImage::new_rgb8(2560, 1440);
        let mut png = Vec::new();
        big.write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
            .unwrap();
        let shot = inline_image("screen", &png).unwrap();
        let url = data_url(&shot).unwrap();
        assert!(url.starts_with("data:image/jpeg;base64,"));
        assert!(path_of(&shot.file).is_none());
        let jpeg = base64::engine::general_purpose::STANDARD
            .decode(url.split_once(',').unwrap().1)
            .unwrap();
        let back = image::load_from_memory(&jpeg).unwrap();
        assert_eq!((back.width(), back.height()), (SCREEN_SIDE, 720));
    }
}
