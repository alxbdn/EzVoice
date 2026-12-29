use std::path::{Path, PathBuf};

const RUNTIME: [&str; 4] = ["msvcp140.dll", "msvcp140_1.dll", "vcruntime140.dll", "vcruntime140_1.dll"];

fn runtime_folder() -> Option<PathBuf> {
    let compiler = cc::windows_registry::find_tool("x86_64-pc-windows-msvc", "cl.exe")?;
    let tools = compiler.path().ancestors().find(|folder| folder.ends_with("VC"))?;
    let inside = |folder: PathBuf| std::fs::read_dir(folder).into_iter().flatten().flatten().map(|entry| entry.path());
    let mut found: Vec<PathBuf> = inside(tools.join("Redist").join("MSVC"))
        .flat_map(|version| inside(version.join("x64")))
        .filter(|folder| folder.join(RUNTIME[0]).is_file() && folder.to_string_lossy().ends_with(".CRT"))
        .collect();
    found.sort();
    found.pop()
}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    let from = runtime_folder().expect("the Visual C++ runtime comes with the Visual Studio C++ Build Tools");
    let into = Path::new("runtime");
    std::fs::create_dir_all(into).expect("the runtime folder can be made");
    for name in RUNTIME {
        std::fs::copy(from.join(name), into.join(name)).expect("the Visual C++ runtime can be copied");
    }
    tauri_build::build()
}
