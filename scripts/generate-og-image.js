import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Generate subtle architectural dot matrix for the background
const dots = [];
for (let y = 40; y < 630; y += 36) {
  for (let x = 40; x < 1200; x += 36) {
    // Fade dots near the very edges
    const dx = Math.abs(x - 600) / 600;
    const dy = Math.abs(y - 315) / 315;
    const opacity = Math.max(0.03, 0.16 * (1 - Math.max(dx, dy) * 0.7)).toFixed(2);
    dots.push(`<circle cx="${x}" cy="${y}" r="1.1" fill="#FAFAFA" opacity="${opacity}" />`);
  }
}

const svg = `
<svg width="1200" height="630" viewBox="0 0 1200 630" fill="none" xmlns="http://www.w3.org/2000/svg">
  <!-- Pure Monochrome Canvas -->
  <rect width="1200" height="630" fill="#000000"/>

  <!-- Subtle Dot Matrix -->
  <g>${dots.join('')}</g>

  <!-- Architectural Outer Hairline Frame -->
  <rect x="48" y="48" width="1104" height="534" fill="none" stroke="#1F1F23" stroke-width="1"/>
  <line x1="48" y1="112" x2="1152" y2="112" stroke="#1F1F23" stroke-width="1"/>
  <line x1="48" y1="518" x2="1152" y2="518" stroke="#1F1F23" stroke-width="1"/>
  <line x1="820" y1="112" x2="820" y2="518" stroke="#1F1F23" stroke-width="1"/>

  <!-- Precision Corner Crosshairs (+) -->
  <g stroke="#52525B" stroke-width="1.2">
    <!-- Top-left -->
    <line x1="42" y1="48" x2="54" y2="48"/>
    <line x1="48" y1="42" x2="48" y2="54"/>
    <!-- Top-right -->
    <line x1="1146" y1="48" x2="1158" y2="48"/>
    <line x1="1152" y1="42" x2="1152" y2="54"/>
    <!-- Bottom-left -->
    <line x1="42" y1="582" x2="54" y2="582"/>
    <line x1="48" y1="576" x2="48" y2="588"/>
    <!-- Bottom-right -->
    <line x1="1146" y1="582" x2="1158" y2="582"/>
    <line x1="1152" y1="576" x2="1152" y2="588"/>
    <!-- Rail intersection -->
    <line x1="814" y1="112" x2="826" y2="112"/>
    <line x1="820" y1="106" x2="820" y2="118"/>
    <line x1="814" y1="518" x2="826" y2="518"/>
    <line x1="820" y1="512" x2="820" y2="524"/>
  </g>

  <!-- Top Bar Brand & Status -->
  <g transform="translate(84, 70)">
    <!-- Mini Monochrome M Mark -->
    <g transform="scale(0.22)">
      <polygon points="12,102 12,22 18,18 28,16 30,98" fill="#FAFAFA"/>
      <polygon points="28,16 36,10 60,54 50,62" fill="#FAFAFA"/>
      <polygon points="60,54 70,58 84,12 92,10" fill="#FAFAFA"/>
      <polygon points="84,12 92,10 108,18 108,102 90,98" fill="#FAFAFA"/>
      <rect x="10" y="98" width="100" height="8" rx="2" fill="#FAFAFA" opacity="0.75"/>
      <line x1="16" y1="86" x2="104" y2="34" stroke="#000000" stroke-width="5" stroke-linecap="round"/>
      <line x1="18" y1="85" x2="103" y2="35" stroke="#FAFAFA" stroke-width="1.5" stroke-linecap="round"/>
    </g>
    <text x="38" y="16" fill="#FAFAFA" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="16" font-weight="700" letter-spacing="-0.4">MANIAC</text>
    <rect x="114" y="1" width="54" height="20" rx="3" fill="#0A0A0A" stroke="#262626" stroke-width="1"/>
    <text x="141" y="15" text-anchor="middle" fill="#A1A1AA" font-family="'JetBrains Mono', Consolas, monospace" font-size="10" font-weight="500" letter-spacing="0.8">LOCAL</text>
  </g>

  <g transform="translate(886, 84)">
    <circle cx="0" cy="-4" r="3" fill="#FAFAFA"/>
    <text x="12" y="0" fill="#A1A1AA" font-family="'JetBrains Mono', Consolas, monospace" font-size="11" font-weight="500" letter-spacing="1.2">OFFLINE-FIRST · AES-256</text>
  </g>

  <!-- Main Left Hero Copy -->
  <g transform="translate(84, 196)">
    <rect x="0" y="0" width="268" height="28" rx="4" fill="#0A0A0A" stroke="#262626" stroke-width="1"/>
    <circle cx="14" cy="14" r="2.8" fill="#FAFAFA"/>
    <text x="26" y="18" fill="#A1A1AA" font-family="'JetBrains Mono', Consolas, monospace" font-size="11" font-weight="500" letter-spacing="1">ZERO CLOUD · INDEXEDDB</text>

    <text x="0" y="96" fill="#FAFAFA" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="58" font-weight="600" letter-spacing="-2.4">
      Turn chaos into
    </text>
    <text x="0" y="160" fill="#FAFAFA" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="58" font-weight="600" letter-spacing="-2.4">
      a system.
    </text>

    <text x="0" y="212" fill="#A1A1AA" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="20" font-weight="400" letter-spacing="-0.3">
      Sovereign, local-first workspace for notes, relational
    </text>
    <text x="0" y="240" fill="#A1A1AA" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="20" font-weight="400" letter-spacing="-0.3">
      databases, active recall, and knowledge graphs.
    </text>
  </g>

  <!-- Right Panel: Monochrome Knowledge Graph Blueprint -->
  <g transform="translate(820, 112)">
    <rect x="0" y="0" width="332" height="406" fill="#050505"/>
    <line x1="0" y1="0" x2="0" y2="406" stroke="#1F1F23" stroke-width="1"/>

    <!-- Graph Edges -->
    <g stroke="#3F3F46" stroke-width="1">
      <line x1="166" y1="186" x2="86" y2="108"/>
      <line x1="166" y1="186" x2="252" y2="112"/>
      <line x1="166" y1="186" x2="92" y2="278"/>
      <line x1="166" y1="186" x2="256" y2="266"/>
      <line x1="86" y1="108" x2="252" y2="112" stroke-dasharray="3 4" opacity="0.5"/>
      <line x1="92" y1="278" x2="256" y2="266" stroke-dasharray="3 4" opacity="0.5"/>
      <line x1="86" y1="108" x2="48" y2="178" opacity="0.5"/>
      <line x1="252" y1="112" x2="290" y2="182" opacity="0.5"/>
    </g>

    <!-- Graph Nodes -->
    <circle cx="166" cy="186" r="24" fill="none" stroke="#3F3F46" stroke-width="1"/>
    <circle cx="166" cy="186" r="10" fill="#FAFAFA"/>
    <text x="166" y="226" text-anchor="middle" fill="#FAFAFA" font-family="'JetBrains Mono', Consolas, monospace" font-size="10" font-weight="600" letter-spacing="1">VAULT</text>

    <circle cx="86" cy="108" r="7" fill="#A1A1AA"/>
    <text x="86" y="92" text-anchor="middle" fill="#A1A1AA" font-family="'JetBrains Mono', Consolas, monospace" font-size="9.5" letter-spacing="0.6">NOTES</text>

    <circle cx="252" cy="112" r="7" fill="#A1A1AA"/>
    <text x="252" y="96" text-anchor="middle" fill="#A1A1AA" font-family="'JetBrains Mono', Consolas, monospace" font-size="9.5" letter-spacing="0.6">DATABASES</text>

    <circle cx="92" cy="278" r="6" fill="#71717A"/>
    <text x="92" y="302" text-anchor="middle" fill="#71717A" font-family="'JetBrains Mono', Consolas, monospace" font-size="9.5" letter-spacing="0.6">RECALL</text>

    <circle cx="256" cy="266" r="6" fill="#71717A"/>
    <text x="256" y="290" text-anchor="middle" fill="#71717A" font-family="'JetBrains Mono', Consolas, monospace" font-size="9.5" letter-spacing="0.6">GRAPH</text>

    <circle cx="48" cy="178" r="4" fill="#52525B"/>
    <circle cx="290" cy="182" r="4" fill="#52525B"/>

    <!-- Bottom Caption inside right rail -->
    <text x="24" y="376" fill="#52525B" font-family="'JetBrains Mono', Consolas, monospace" font-size="10" letter-spacing="0.8">SYS // 0MS LATENCY</text>
  </g>

  <!-- Bottom Spec Strip -->
  <g transform="translate(84, 555)">
    <text x="0" y="0" fill="#FAFAFA" font-family="'JetBrains Mono', Consolas, monospace" font-size="13" font-weight="500">maniacc.vercel.app</text>
    <text x="240" y="0" fill="#71717A" font-family="'JetBrains Mono', Consolas, monospace" font-size="11.5" letter-spacing="0.8">0MS READS</text>
    <text x="360" y="0" fill="#71717A" font-family="'JetBrains Mono', Consolas, monospace" font-size="11.5" letter-spacing="0.8">100% OFFLINE</text>
    <text x="500" y="0" fill="#71717A" font-family="'JetBrains Mono', Consolas, monospace" font-size="11.5" letter-spacing="0.8">AES-256-GCM</text>
    <text x="640" y="0" fill="#71717A" font-family="'JetBrains Mono', Consolas, monospace" font-size="11.5" letter-spacing="0.8">FREE · NO LOGIN</text>
  </g>
</svg>
`;

async function generate() {
  const publicDir = path.resolve(__dirname, '../public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  const outputPath = path.join(publicDir, 'og-image.png');
  await sharp(Buffer.from(svg))
    .png({ quality: 95, compressionLevel: 8 })
    .toFile(outputPath);

  console.log(`Generated monochrome OG Image at ${outputPath}`);
}

generate().catch(err => {
  console.error(err);
  process.exit(1);
});
