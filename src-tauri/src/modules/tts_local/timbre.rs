//! How a voice sounds regardless of its words: the long-term average spectrum. Used by the
//! casting of feeling references (`casting.rs`) to keep the clones close to the card's voice.

/// Mono samples and rate of a WAV in memory.
pub fn wav_mono(bytes: &[u8]) -> Result<(Vec<f32>, u32), String> {
    let mut reader = hound::WavReader::new(std::io::Cursor::new(bytes))
        .map_err(|e| crate::err!("backend.tts.synthFailed", error = e))?;
    let spec = reader.spec();
    let channels = usize::from(spec.channels.max(1));
    let samples: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => reader.samples::<f32>().flatten().collect(),
        hound::SampleFormat::Int => reader
            .samples::<i16>()
            .flatten()
            .map(|s| f32::from(s) / f32::from(i16::MAX))
            .collect(),
    };
    let mono = samples
        .chunks(channels)
        .map(|c| c.iter().sum::<f32>() / channels as f32)
        .collect();
    Ok((mono, spec.sample_rate))
}

/// The voice's colour regardless of words and loudness: the long-term average spectrum of the
/// voiced frames in 32 log-spaced bands (100 Hz … 7 kHz, Goertzel), in dB, mean removed.
/// Same voice, other sentence: correlation ~0.92; another character: ~0.27 (GPU test 16.12.2026).
pub fn timbre(mono: &[f32], rate: u32) -> Vec<f32> {
    const BANDS: usize = 32;
    let frame = 1024usize;
    let freqs: Vec<f32> = (0..BANDS * 3)
        .map(|i| 100.0 * (70.0f32).powf(i as f32 / (BANDS * 3 - 1) as f32))
        .collect();
    let window: Vec<f32> = (0..frame)
        .map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / frame as f32).cos())
        .collect();
    let mut sum = vec![0.0f64; BANDS];
    let mut frames = 0;
    for chunk in mono.chunks(frame / 2).collect::<Vec<_>>().windows(2) {
        let samples: Vec<f32> = chunk[0].iter().chain(chunk[1]).copied().collect();
        if samples.len() < frame {
            break;
        }
        let energy: f32 = samples.iter().map(|x| x * x).sum::<f32>() / frame as f32;
        if energy < 1e-4 {
            continue;
        }
        frames += 1;
        for (i, f) in freqs.iter().enumerate() {
            let w = 2.0 * std::f32::consts::PI * f / rate as f32;
            let coeff = 2.0 * w.cos();
            let (mut s1, mut s2) = (0.0f32, 0.0f32);
            for (x, win) in samples.iter().zip(&window) {
                let s0 = x * win + coeff * s1 - s2;
                s2 = s1;
                s1 = s0;
            }
            sum[i / 3] += f64::from(s1 * s1 + s2 * s2 - coeff * s1 * s2);
        }
    }
    let db: Vec<f32> = sum
        .iter()
        .map(|e| 10.0 * ((e / f64::from(frames.max(1))).max(1e-12)).log10() as f32)
        .collect();
    let mean = db.iter().sum::<f32>() / db.len() as f32;
    db.iter().map(|v| v - mean).collect()
}

/// Correlation of two timbre curves (1 = the same colour).
pub fn timbre_similarity(a: &[f32], b: &[f32]) -> f32 {
    let dot: f32 = a.iter().zip(b).map(|(x, y)| x * y).sum();
    let norm = |v: &[f32]| v.iter().map(|x| x * x).sum::<f32>().sqrt();
    dot / (norm(a) * norm(b)).max(1e-9)
}

/// Average of several timbre curves (the voice's colour over many lines).
pub fn mean_timbre(curves: &[Vec<f32>]) -> Vec<f32> {
    let n = curves.len().max(1) as f32;
    (0..curves.first().map_or(0, Vec::len))
        .map(|i| curves.iter().map(|c| c[i]).sum::<f32>() / n)
        .collect()
}
