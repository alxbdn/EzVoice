use ezvoice_engine::transcriber::HEARD_RATE;
use std::time::Duration;
use windows::core::Error;
use windows::Win32::Foundation::E_ACCESSDENIED;
use windows::Win32::Media::Audio::{
    eCapture, eConsole, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator,
    AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,
    AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, WAVEFORMATEX,
};
use windows::Win32::System::Com::{CoCreateInstance, CoIncrementMTAUsage, CLSCTX_ALL};

const FLOAT_SAMPLES: u16 = 3;
const SAMPLE_BYTES: u16 = 4;
const BUFFER_OF_ONE_SECOND: i64 = 10_000_000;
const BETWEEN_READS: Duration = Duration::from_millis(50);

struct Open {
    client: IAudioClient,
    capture: IAudioCaptureClient,
}

impl Drop for Open {
    fn drop(&mut self) {
        let _ = unsafe { self.client.Stop() };
    }
}

fn keep_loaded() {
    static KEPT: std::sync::Once = std::sync::Once::new();
    KEPT.call_once(|| {
        let _ = unsafe { CoIncrementMTAUsage() };
    });
}

fn message(error: Error) -> String {
    if error.code() == E_ACCESSDENIED { "microphone-denied" } else { "no-microphone" }.into()
}

fn open() -> windows::core::Result<Open> {
    let format = WAVEFORMATEX {
        wFormatTag: FLOAT_SAMPLES,
        nChannels: 1,
        nSamplesPerSec: HEARD_RATE as u32,
        nAvgBytesPerSec: HEARD_RATE as u32 * u32::from(SAMPLE_BYTES),
        nBlockAlign: SAMPLE_BYTES,
        wBitsPerSample: SAMPLE_BYTES * 8,
        cbSize: 0,
    };
    let converted = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let client: IAudioClient = devices.GetDefaultAudioEndpoint(eCapture, eConsole)?.Activate(CLSCTX_ALL, None)?;
        client.Initialize(AUDCLNT_SHAREMODE_SHARED, converted, BUFFER_OF_ONE_SECOND, 0, &format, None)?;
        let capture = client.GetService()?;
        client.Start()?;
        Ok(Open { client, capture })
    }
}

fn read(open: &Open, sound: &mut Vec<f32>) -> windows::core::Result<()> {
    unsafe {
        while open.capture.GetNextPacketSize()? > 0 {
            let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0, 0);
            open.capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
            if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || data.is_null() {
                sound.resize(sound.len() + frames as usize, 0.0);
            } else {
                sound.extend_from_slice(std::slice::from_raw_parts(data.cast(), frames as usize));
            }
            open.capture.ReleaseBuffer(frames)?;
        }
    }
    Ok(())
}

#[cfg(debug_assertions)]
fn recorded_sound() -> Option<Vec<f32>> {
    let bytes = std::fs::read(std::env::var_os("EZVOICE_MICROPHONE")?).ok()?;
    Some(bytes.as_chunks().0.iter().map(|sample| f32::from_le_bytes(*sample)).collect())
}

#[cfg(not(debug_assertions))]
fn recorded_sound() -> Option<Vec<f32>> {
    None
}

fn replay(sound: &[f32], goes_on: &dyn Fn() -> bool, hear: &mut dyn FnMut(&[f32])) {
    let mut parts = sound.chunks(HEARD_RATE / 20);
    while goes_on() {
        std::thread::sleep(BETWEEN_READS);
        hear(parts.next().unwrap_or(&[0.0; HEARD_RATE / 20]));
    }
}

pub fn record(goes_on: &dyn Fn() -> bool, hear: &mut dyn FnMut(&[f32])) -> Result<(), String> {
    if let Some(sound) = recorded_sound() {
        replay(&sound, goes_on, hear);
        return Ok(());
    }
    keep_loaded();
    let open = open().map_err(message)?;
    let mut sound = Vec::new();
    while goes_on() {
        std::thread::sleep(BETWEEN_READS);
        read(&open, &mut sound).map_err(message)?;
        hear(&sound);
        sound.clear();
    }
    Ok(())
}
