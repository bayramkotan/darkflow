# 🌌 DarkFlow — GNN-Accelerated Dark Matter Cosmological Emulator

<div align="center">

![DarkFlow Banner](https://img.shields.io/badge/DarkFlow-v2.0-6644ee?style=for-the-badge&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMTAiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzY2NDRlZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9zdmc+)
![Physics](https://img.shields.io/badge/Physics-NFW_·_SPH_·_Hubble-3b6bfa?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-34d399?style=for-the-badge)
![React](https://img.shields.io/badge/React-18+-61DAFB?style=for-the-badge&logo=react)

**Gerçek zamanlı, tarayıcı tabanlı kozmolojik N-body simülatörü.**  
Graf Sinir Ağları (GNN) ile hızlandırılmış karanlık madde halo oluşumu, Hubble genişlemesi ve termodinamik baryonik fizik.

[🚀 Canlı Demo](#kurulum) · [📖 Fizik](#fizik-motoru) · [🛠️ Kurulum](#kurulum) · [🤝 Katkı](#katkı)

</div>

---

## ✨ Özellikler

### Fizik Motoru
| Bileşen | Detay |
|---|---|
| **NFW Profili** | `ρ(r) = ρₛ / (x(1+x)²)` — Navarro-Frenk-White gerçek inverse-CDF örnekleme |
| **Barnes-Hut Ağacı** | θ=0.68, O(N log N) gravitasyon hesabı |
| **Adaptif Leapfrog++** | Her parçacık için bağımsız `dt` — CFL koşulu tabanlı |
| **GNN SPH Yoğunluk** | Gaussian kernel yoğunluk tahmini + komşu mesaj iletimi |
| **Termodinamik** | Isı iletimi, sıkışma ısıtması, baryonik soğuma (γ=5/3) |
| **Hubble Genişlemesi** | Planck 2018: H₀=67.4, Ω_M=0.315, Ω_Λ=0.685 |

### Görselleştirme Modları
- **N-Body Simülasyonu** — piksel düzeyinde yoğunluk alanı + contour haritası + GNN kenar grafı + yörünge izleri
- **3D Projeksiyon** — otomatik dönen perspektif, z-sıralı derinlik renderlama
- **Faz Uzayı Diyagramı** — x vs vx scatter, yapı oluşumunu gerçek zamanlı izle
- **Güç Spektrumu P(k)** — Harrison-Zel'dovich referansı ile karşılaştırmalı

### Simülasyon Presetleri
| Preset | Açıklama |
|---|---|
| 🌀 Spiral Galaksi | NFW halo + baryon disk + spiral kollar |
| ⊕ Küme Çarpışması | Bullet Cluster benzeri — 2 halo birleşmesi |
| ∿ Kozmik Ağ | Büyük ölçek filament yapısı |
| ○ İzole NFW Halo | Saf karanlık madde halesi |
| · Kozmik Boşluk | Void + çevreleyen filament |
| ↓ Kütleçekim Çöküşü | Soğuk başlangıç → yapı oluşumu |

---

## 📁 Proje Yapısı

```
darkflow/
├── DarkFlow.jsx        # React/JSX versiyonu (Vite / CRA ile)
├── DarkFlow.html       # Standalone HTML — kurulum gerektirmez
└── README.md
```

---

## 🚀 Kurulum

### Seçenek 1 — Standalone HTML (Sıfır Kurulum)

```bash
# Repoyu klonla
git clone https://github.com/KULLANICI_ADI/darkflow.git
cd darkflow

# DarkFlow.html dosyasını tarayıcıda aç
open DarkFlow.html          # macOS
start DarkFlow.html         # Windows
xdg-open DarkFlow.html      # Linux
```

> **Not:** `DarkFlow.html` tamamen bağımsızdır. Herhangi bir sunucu veya paket gerektirmez.

---

### Seçenek 2 — React (JSX) ile Vite

```bash
# Repoyu klonla
git clone https://github.com/KULLANICI_ADI/darkflow.git
cd darkflow

# Bağımlılıkları yükle
npm install

# Geliştirme sunucusunu başlat
npm run dev
```

Tarayıcıda aç: [http://localhost:5173](http://localhost:5173)

**`package.json` (Vite + React):**
```json
{
  "name": "darkflow",
  "version": "2.0.0",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.0.0",
    "vite": "^5.0.0"
  }
}
```

**`vite.config.js`:**
```js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
})
```

**`index.html` (Vite entry point):**
```html
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DarkFlow</title>
  <link href="https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Exo+2:wght@200;400;700;900&display=swap" rel="stylesheet">
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/main.jsx"></script>
</body>
</html>
```

**`src/main.jsx`:**
```jsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import DarkFlow from '../DarkFlow.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <DarkFlow />
  </React.StrictMode>
)
```

---

### Seçenek 3 — Create React App

```bash
npx create-react-app darkflow-app
cd darkflow-app

# DarkFlow.jsx'i src/ klasörüne kopyala
cp /path/to/DarkFlow.jsx src/DarkFlow.jsx

# src/App.js'i güncelle
echo "import DarkFlow from './DarkFlow'; export default DarkFlow;" > src/App.js

# Google Fonts'u public/index.html <head>'ine ekle
# <link href="https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Exo+2:wght@200;400;700;900&display=swap" rel="stylesheet">

npm start
```

---

### Seçenek 4 — GitHub Pages Deploy

```bash
# Vite ile build al
npm run build

# gh-pages paketi ile deploy et
npm install -D gh-pages
```

**`package.json`'a ekle:**
```json
{
  "homepage": "https://KULLANICI_ADI.github.io/darkflow",
  "scripts": {
    "predeploy": "npm run build",
    "deploy": "gh-pages -d dist"
  }
}
```

```bash
npm run deploy
```

> **Standalone HTML için GitHub Pages:** `DarkFlow.html`'yi `index.html` olarak yeniden adlandır, doğrudan root'a push et — hiçbir build adımı gerekmez.

---

## 🧪 Fizik Motoru

### NFW Karanlık Madde Profili

```
ρ(r) = ρₛ / [ (r/rₛ) × (1 + r/rₛ)² ]
```

Dairesel hız eğrisi:
```
v_c(r) = √[ G × M(r) / r ]    where    M(r) = 4πρₛrₛ³ [ ln(1+r/rₛ) - r/(rₛ+r) ]
```

### Adaptif Leapfrog++ Zaman Adımı

Her parçacık için dinamik `dt`:
```
dt_i = η × min( |v_i| / |a_i| ,  √(ε / |a_i|) )
dt_i = clamp(dt_i, dt_min, dt_max)
```
`η = 0.022` (doğruluk parametresi), `ε = 14px` (softening uzunluğu)

### SPH Yoğunluk Tahmini (GNN Mesaj Geçişi)

```
ρ_i = Σⱼ mⱼ × W(|r_i - r_j|, h)    where    W(r,h) = exp(-3.5 × (r/h)²)
```

Termal evrim:
```
dT_i/dt = κ × Σⱼ (Tⱼ - Tᵢ) × W_ij  +  (γ-1) × ρ_i × ∇·v  -  λ × T_i
```

### Kozmolojik Parametreler (Planck 2018)

| Parametre | Değer |
|---|---|
| H₀ | 67.4 km/s/Mpc |
| Ω_M | 0.315 |
| Ω_DM | 0.265 |
| Ω_b | 0.049 |
| Ω_Λ | 0.685 |
| σ₈ | 0.811 |
| n_s | 0.965 |

---

## 🎮 Kullanım

| Kontrol | Açıklama |
|---|---|
| **▶ BAŞLAT / ⏸ DURDUR** | Simülasyonu başlat/durdur |
| **↺ SIFIRLA** | Seçili preset ile yeniden başlat |
| **Hız slider** | Kare başına adım sayısı (×1 – ×5) |
| **N slider** | Parçacık sayısı (80 – 320) |
| **Hubble toggle** | Kozmik genişlemeyi aç/kapat |
| **Görünüm butonları** | N-Body / 3D / Faz Uzayı / P(k) |
| **Katman toggle** | Karanlık madde, baryonlar, sıcaklık alanı, contour, GNN kenarları, izler |

---

## 🛠️ Geliştirme Notları

- **Performans:** Barnes-Hut ağacı her adımda yeniden inşa edilir. N>300 için frame drop yaşanabilir — SPH geçişini her 6 adımda bir çalıştırarak dengelenir.
- **GNN Görselleştirme:** Gerçek bir sinir ağı değil, SPH kernel tabanlı yoğunluk tahmini ve komşu grafı görselleştirmesidir. Gerçek GNN emülatör entegrasyonu için `bhForce()` yerine eğitilmiş bir model bağlanabilir.
- **3D Z-koordinatı:** 2D simülasyon üzerine eklenen dekoratif z-ekseni. Gerçek 3D için 3-boyutlu Barnes-Hut octree gerekir.

---

## 🤝 Katkı

```bash
git clone https://github.com/KULLANICI_ADI/darkflow.git
cd darkflow
git checkout -b feature/yeni-ozellik
# Değişikliklerini yap
git commit -m "feat: yeni özellik açıklaması"
git push origin feature/yeni-ozellik
# Pull Request aç
```

---

## 📄 Lisans

MIT © 2025 — [Bayram](https://github.com/KULLANICI_ADI)

---

<div align="center">
<sub>
Karanlık madde evreni kütlesinin ~%27'sini oluşturur — ama hâlâ doğrudan gözlemlenemez.<br>
DarkFlow, bu görünmez yapıyı simüle ederek kozmolojik büyük ölçek yapı oluşumunu görselleştirir.
</sub>
</div>
