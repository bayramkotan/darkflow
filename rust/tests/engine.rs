use darkflow::{Simulation, PRESETS};

#[test]
fn presets_are_listed() {
    let names: Vec<&str> = PRESETS.iter().map(|p| p.0).collect();
    assert_eq!(names, ["halo", "spiral", "merger", "collapse"]);
}

#[test]
fn unknown_preset_is_an_error() {
    assert!(Simulation::new("nope", 50, 1, 0.0).is_err());
}

#[test]
fn deterministic_for_a_seed() {
    let mut a = Simulation::new("spiral", 60, 5, 0.0).unwrap();
    let mut b = Simulation::new("spiral", 60, 5, 0.0).unwrap();
    a.run(15);
    b.run(15);
    assert_eq!(a.stats().total_energy, b.stats().total_energy);
}

#[test]
fn total_momentum_is_zero() {
    let s = Simulation::new("merger", 80, 3, 0.0).unwrap();
    let mx: f64 = s.vx.iter().sum::<f64>() / s.n as f64;
    let my: f64 = s.vy.iter().sum::<f64>() / s.n as f64;
    assert!(mx.abs() < 1e-9 && my.abs() < 1e-9);
}

#[test]
fn baryon_fraction() {
    let s = Simulation::new("spiral", 100, 1, 0.0).unwrap().stats();
    assert!((s.dark_fraction - 0.83).abs() < 1e-9);
    assert_eq!(Simulation::new("halo", 50, 1, 0.0).unwrap().stats().dark_fraction, 1.0);
}

#[test]
fn energy_is_roughly_conserved() {
    let mut s = Simulation::new("halo", 100, 1, 0.0).unwrap();
    let e0 = s.stats().total_energy;
    s.run(80);
    let e1 = s.stats().total_energy;
    assert!(((e1 - e0) / e0).abs() < 0.05);
}

#[test]
fn hubble_grows_the_scale_factor() {
    let mut s = Simulation::new("halo", 50, 1, 0.01).unwrap();
    s.run(20);
    assert!(s.stats().scale_factor > 1.0);
}

#[test]
fn spectrum_shape() {
    let spec = Simulation::new("spiral", 100, 1, 0.0).unwrap().spectrum(15, 32);
    assert_eq!(spec.len(), 15);
    assert!(spec.iter().all(|(_, p)| p.is_finite() && *p >= 0.0));
}

#[test]
fn csv_has_header_and_rows() {
    let csv = Simulation::new("halo", 10, 1, 0.0).unwrap().to_csv();
    let lines: Vec<&str> = csv.lines().collect();
    assert_eq!(lines.len(), 11);
    assert!(lines[0].starts_with("x,y,vx,vy"));
}

#[test]
fn version_compare() {
    use darkflow::is_newer;
    assert!(is_newer("0.0.4", "0.0.3"));
    assert!(is_newer("0.1.0", "0.0.9"));
    assert!(is_newer("1.0", "0.9.9"));
    assert!(!is_newer("0.0.3", "0.0.3"));
    assert!(!is_newer("0.0.2", "0.0.3"));
    assert!(!is_newer("0.0.3.0", "0.0.3"));
}

#[test]
fn cargo_search_output_is_parsed() {
    use darkflow::parse_cargo_search;
    let out = "darkflow = \"0.0.3\"    # 2D toy dark matter simulator\nnote: to learn more about a package, run `cargo info <name>`\n";
    assert_eq!(parse_cargo_search(out, "darkflow").as_deref(), Some("0.0.3"));
    assert_eq!(parse_cargo_search("darkflow-sim = \"1.0.0\"\n", "darkflow"), None);
    assert_eq!(parse_cargo_search("", "darkflow"), None);
}

#[test]
fn web_routes() {
    use darkflow::web::route;
    let (status, ctype, body) = route("GET", "/");
    assert_eq!(status, "200 OK");
    assert!(ctype.starts_with("text/html"));
    assert!(body.contains("DarkFlow") && body.contains("from \"/engine.js\""));
    assert!(route("GET", "/engine.js").2.contains("export class Simulation"));
    assert_eq!(route("GET", "/api/version").2, format!("{{\"version\":\"{}\"}}", darkflow::VERSION));
    for bad in ["/Cargo.toml", "/%2e%2e/Cargo.toml", "/src/lib.rs", "/nope"] {
        assert_eq!(route("GET", bad).0, "404 Not Found", "{}", bad);
    }
    assert_eq!(route("POST", "/").0, "405 Method Not Allowed");
}

#[test]
fn web_server_answers_over_tcp() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || darkflow::web::serve(listener));
    let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
    s.write_all(b"GET /api/version HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
    let mut out = String::new();
    s.read_to_string(&mut out).unwrap();
    assert!(out.starts_with("HTTP/1.1 200 OK"));
    assert!(out.contains("Content-Security-Policy"));
    assert!(out.ends_with(&format!("{{\"version\":\"{}\"}}", darkflow::VERSION)));
}
