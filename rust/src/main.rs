use std::process::ExitCode;

use darkflow::{is_newer, parse_cargo_search, Simulation, Stats, PRESETS, VERSION};

const USAGE: &str = "2D toy dark matter N-body simulator

Usage:
  darkflow presets
  darkflow run [options]        run a simulation and print its statistics
  darkflow spectrum [options]   run a simulation and print its power spectrum P(k)
  darkflow serve [--port N] [--host H] [--open]
                                open the interactive web interface (default http://127.0.0.1:8321)
  darkflow update [--check]     install the newest release from crates.io (--check only looks)
  darkflow -V | --version

Options:
  --preset NAME     halo | spiral | merger | collapse   (default: spiral)
  -n, --particles N number of particles                  (default: 200)
  --steps N         number of steps                      (default: 300)
  --seed N          random seed                          (default: 42)
  --hubble H        Hubble rate, 0 = off                 (default: 0)
  --every N         print every N steps (run)
  --json            print the result as JSON (run)
  --csv PATH        write the final particles to a CSV file (run)
";

struct Opts {
    preset: String,
    n: usize,
    steps: usize,
    seed: u32,
    hubble: f64,
    every: usize,
    json: bool,
    csv: Option<String>,
}

fn parse(args: &[String]) -> Result<Opts, String> {
    let mut o = Opts {
        preset: "spiral".to_string(),
        n: 200,
        steps: 300,
        seed: 42,
        hubble: 0.0,
        every: 0,
        json: false,
        csv: None,
    };
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        let mut value = |name: &str| -> Result<String, String> {
            i += 1;
            args.get(i).cloned().ok_or_else(|| format!("{} needs a value", name))
        };
        match a {
            "--preset" => o.preset = value(a)?,
            "-n" | "--particles" => o.n = value(a)?.parse().map_err(|_| "invalid particle count".to_string())?,
            "--steps" => o.steps = value(a)?.parse().map_err(|_| "invalid step count".to_string())?,
            "--seed" => o.seed = value(a)?.parse().map_err(|_| "invalid seed".to_string())?,
            "--hubble" => o.hubble = value(a)?.parse().map_err(|_| "invalid hubble rate".to_string())?,
            "--every" => o.every = value(a)?.parse().map_err(|_| "invalid --every value".to_string())?,
            "--csv" => o.csv = Some(value(a)?),
            "--json" => o.json = true,
            other => return Err(format!("unknown option {}", other)),
        }
        i += 1;
    }
    if !PRESETS.iter().any(|p| p.0 == o.preset) {
        let names: Vec<&str> = PRESETS.iter().map(|p| p.0).collect();
        return Err(format!("unknown preset '{}'; choose one of {}", o.preset, names.join(", ")));
    }
    Ok(o)
}

fn drift(e0: f64, e: f64) -> f64 {
    if e0 != 0.0 {
        (e - e0) / e0.abs() * 100.0
    } else {
        0.0
    }
}

fn stats_json(s: &Stats, pad: &str) -> String {
    format!(
        "{{\n{p}  \"step\": {},\n{p}  \"t\": {},\n{p}  \"scale_factor\": {},\n{p}  \"n\": {},\n{p}  \"dark_fraction\": {},\n{p}  \"kinetic\": {},\n{p}  \"potential\": {},\n{p}  \"total_energy\": {},\n{p}  \"virial\": {},\n{p}  \"max_density\": {},\n{p}  \"max_temp\": {},\n{p}  \"cm_drift\": {}\n{p}}}",
        s.step, s.t, s.scale_factor, s.n, s.dark_fraction, s.kinetic, s.potential, s.total_energy,
        s.virial, s.max_density, s.max_temp, s.cm_drift,
        p = pad
    )
}

fn cmd_run(o: &Opts) -> Result<(), String> {
    let mut sim = Simulation::new(&o.preset, o.n, o.seed, o.hubble)?;
    let s0 = sim.stats();
    let every = if o.every > 0 { o.every } else { (o.steps / 5).max(1) };
    if !o.json {
        println!(
            "DarkFlow {}  preset={} n={} steps={} seed={} hubble={}",
            VERSION, o.preset, o.n, o.steps, o.seed, o.hubble
        );
        println!(
            "{:>6} {:>9} {:>9} {:>8} {:>8} {:>7}",
            "step", "t", "E_drift%", "virial", "max_rho", "max_T"
        );
        println!(
            "{:>6} {:>9.2} {:>9.4} {:>8.4} {:>8.3} {:>7.3}",
            0, s0.t, 0.0, s0.virial, s0.max_density, s0.max_temp
        );
    }
    for i in 1..=o.steps {
        sim.step();
        if !o.json && (i % every == 0 || i == o.steps) {
            let s = sim.stats();
            println!(
                "{:>6} {:>9.2} {:>9.4} {:>8.4} {:>8.3} {:>7.3}",
                i,
                s.t,
                drift(s0.total_energy, s.total_energy),
                s.virial,
                s.max_density,
                s.max_temp
            );
        }
    }
    let s = sim.stats();
    if let Some(path) = &o.csv {
        std::fs::write(path, sim.to_csv()).map_err(|e| format!("cannot write {}: {}", path, e))?;
    }
    if o.json {
        println!("{{");
        println!("  \"version\": \"{}\",", VERSION);
        println!("  \"preset\": \"{}\",", o.preset);
        println!("  \"n\": {},", o.n);
        println!("  \"steps\": {},", o.steps);
        println!("  \"seed\": {},", o.seed);
        println!("  \"hubble\": {},", o.hubble);
        println!("  \"initial\": {},", stats_json(&s0, "  "));
        println!("  \"final\": {},", stats_json(&s, "  "));
        println!("  \"energy_drift_percent\": {}", drift(s0.total_energy, s.total_energy));
        println!("}}");
    } else if let Some(path) = &o.csv {
        println!("particles written to {}", path);
    }
    Ok(())
}

fn cmd_spectrum(o: &Opts) -> Result<(), String> {
    let mut sim = Simulation::new(&o.preset, o.n, o.seed, o.hubble)?;
    sim.run(o.steps);
    let spec = sim.spectrum(15, 32);
    let top = spec.iter().map(|p| p.1).fold(0.0f64, f64::max);
    let top = if top > 0.0 { top } else { 1.0 };
    println!(
        "DarkFlow {}  P(k)  preset={} n={} steps={} seed={}",
        VERSION, o.preset, o.n, o.steps, o.seed
    );
    println!("{:>7} {:>12}", "k", "P(k)");
    for (k, p) in spec {
        let bar = "#".repeat((p / top * 40.0).round() as usize);
        println!("{:>7.3} {:>12.4} {}", k, p, bar);
    }
    Ok(())
}

fn cmd_update(args: &[String]) -> Result<(), String> {
    let mut check = false;
    for a in args {
        match a.as_str() {
            "--check" => check = true,
            other => return Err(format!("unknown option {}", other)),
        }
    }
    println!("darkflow {}", VERSION);
    let out = std::process::Command::new("cargo")
        .args(["search", "darkflow", "--limit", "1"])
        .output()
        .map_err(|e| format!("cannot run cargo: {}", e))?;
    if !out.status.success() {
        return Err("cannot reach crates.io (cargo search failed)".to_string());
    }
    let latest = parse_cargo_search(&String::from_utf8_lossy(&out.stdout), "darkflow")
        .ok_or_else(|| "cannot read the latest version from cargo search".to_string())?;
    if !is_newer(&latest, VERSION) {
        println!("You already have the newest version.");
        return Ok(());
    }
    println!("New version available: {}", latest);
    if check {
        println!("Run `darkflow update` to install it (cargo install darkflow).");
        return Ok(());
    }
    if cfg!(windows) {
        println!("Windows cannot replace a running program. Run this instead:");
        println!("  cargo install darkflow");
        return Ok(());
    }
    println!("Running: cargo install darkflow");
    let status = std::process::Command::new("cargo")
        .args(["install", "darkflow"])
        .status()
        .map_err(|e| format!("cannot run cargo: {}", e))?;
    if !status.success() {
        return Err("the install failed; try: cargo install darkflow".to_string());
    }
    println!("Updated. Run `darkflow --version` to confirm.");
    Ok(())
}

fn cmd_serve(args: &[String]) -> Result<(), String> {
    let mut port: u16 = 8321;
    let mut host = "127.0.0.1".to_string();
    let mut open = false;
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--port" => {
                i += 1;
                port = args
                    .get(i)
                    .ok_or("--port needs a value")?
                    .parse()
                    .map_err(|_| "invalid port".to_string())?;
            }
            "--host" => {
                i += 1;
                host = args.get(i).ok_or("--host needs a value")?.clone();
            }
            "--open" => open = true,
            other => return Err(format!("unknown option {}", other)),
        }
        i += 1;
    }
    let listener = std::net::TcpListener::bind((host.as_str(), port))
        .map_err(|e| format!("cannot start the server: {}", e))?;
    let shown = if host == "0.0.0.0" { "localhost" } else { host.as_str() };
    let url = format!("http://{}:{}/", shown, listener.local_addr().map(|a| a.port()).unwrap_or(port));
    println!("DarkFlow {} web interface: {}", VERSION, url);
    println!("Press Ctrl+C to stop.");
    if open {
        darkflow::web::open_browser(&url);
    }
    darkflow::web::serve(listener);
    Ok(())
}

fn run(args: &[String]) -> Result<(), String> {
    match args.first().map(String::as_str) {
        None | Some("-h") | Some("--help") => {
            print!("darkflow {} - {}", VERSION, USAGE);
            Ok(())
        }
        Some("-V") | Some("--version") => {
            println!("darkflow {}", VERSION);
            Ok(())
        }
        Some("presets") => {
            for (name, text) in PRESETS {
                println!("{:<9} {}", name, text);
            }
            Ok(())
        }
        Some("run") => cmd_run(&parse(&args[1..])?),
        Some("spectrum") => cmd_spectrum(&parse(&args[1..])?),
        Some("update") => cmd_update(&args[1..]),
        Some("serve") => cmd_serve(&args[1..]),
        Some(other) => Err(format!("unknown command '{}'", other)),
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(msg) => {
            eprintln!("darkflow: {}", msg);
            ExitCode::from(2)
        }
    }
}
