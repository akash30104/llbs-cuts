export const SITE_CONFIG = {
  appName: 'LLBS Cuts',
  tagline: 'Edit videos by clicking, or let AI do it while you watch.',
  githubRepo: 'akash30104/llbs-cuts',
  siteUrl: 'https://akash30104.github.io/llbs-cuts',
  contactEmail: 'support@example.com',
  isUnsignedBuild: true,
  fallbackVersion: '1.0.0',
  fallbackDate: '2026-11-25',
};

export const NAV_ITEMS = [
  { id: 'home', label: 'Home' },
  { id: 'download', label: 'Download' },
  { id: 'guide', label: 'AI Guide' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'changelog', label: 'Changelog' },
] as const;

export type PageId = (typeof NAV_ITEMS)[number]['id'];

export const HOME_CONTENT = {
  badge: '100% Local • macOS & Windows • Open Source (MIT)',
  headline: 'LLBS Cuts',
  subheadline: 'Edit videos by clicking, or let AI do it while you watch.',
  description:
    'A fast, focused desktop app for timestamps, cuts, crops, and reference presets. No cloud uploads, no accounts, and live Antigravity AI control via MCP.',
  primaryCta: 'Download for Free',
  secondaryCta: 'Connect Antigravity (MCP)',
  demoCaption: 'Demo placeholder — replace with a looping 10s screen capture of LLBS Cuts + AI cursor',
  features: [
    {
      title: 'Timestamps',
      description:
        'Set exact Start and End times in mm:ss.ms, scrub the timeline, or press I and O at the playhead. Inputs and handles stay synced.',
    },
    {
      title: 'Cut',
      description:
        'Keep your selected range or press S to split into clips at the playhead. Delete unwanted segments and export joined clips seamlessly.',
    },
    {
      title: 'Crop',
      description:
        'Drag and resize an 8-handle crop box in source video pixels with Free, 9:16, 1:1, 4:5, and 16:9 locks — safe on any window size.',
    },
  ],
  aiBlock: {
    title: 'AI cursor with Antigravity (MCP)',
    subtitle: 'Watch every AI edit happen live on screen — and stay in control.',
    description:
      'Connect Antigravity over a local token-authenticated MCP bridge. An animated AI cursor moves along curved paths to the real timeline handles, crop box, and buttons. Press Esc or move your mouse at any time to pause or stop.',
    bullets: [
      'One-step Undo/Redo for every AI edit and preset',
      'Localhost-only WebSocket with per-launch random token',
      'Adjustable cursor speed: Slow, Normal, Fast, or Instant',
    ],
  },
  presetsBlock: {
    title: 'Reference Presets',
    subtitle: 'Turn any reference video into a reusable one-click style.',
    description:
      'Drop a reference clip to detect its aspect ratio, length, thumbnail, 3-second hover preview, and scene-cut rhythm — or start with 6 built-in presets for Reels, Shorts, Square, Portrait, and YouTube.',
  },
  faq: [
    {
      q: 'Do my videos get uploaded to the cloud?',
      a: 'Never. All video decoding, trimming, cropping, preset analysis, and FFmpeg exports run 100% locally on your computer.',
    },
    {
      q: 'Can I edit manually without AI?',
      a: 'Yes. LLBS Cuts is a full standalone desktop app. Connecting Antigravity via MCP is completely optional.',
    },
    {
      q: 'What happens if the AI cursor edits the wrong thing?',
      a: 'Move your mouse or press any key to pause, press Esc to stop immediately, or press Ctrl/Cmd+Z to undo the entire AI step in one click.',
    },
    {
      q: 'Which video formats are supported?',
      a: 'Open MP4, MOV, MKV, and WebM files. Exports render locally to H.264/AAC MP4 using bundled FFmpeg.',
    },
  ],
};

export const DOWNLOAD_CONTENT = {
  title: 'Download LLBS Cuts',
  subtitle: 'Free, local desktop installer for macOS and Windows.',
  requirements: {
    mac: ['macOS 12 Monterey or later', 'Apple Silicon (arm64) or Intel (x64)', '4 GB RAM, ~350 MB free disk'],
    win: ['Windows 10 or Windows 11 (64-bit)', 'x64 processor', '4 GB RAM, ~350 MB free disk'],
  },
  unsignedSteps: {
    title: 'Opening an unsigned test build',
    mac: 'On macOS: Right-click (or Control-click) LLBS Cuts.app in Applications -> choose Open -> click Open in the confirmation dialog.',
    win: 'On Windows: If SmartScreen appears, click "More info" -> click "Run anyway".',
  },
};

export const GUIDE_CONTENT = {
  title: 'Connect Antigravity (MCP)',
  subtitle: 'Control LLBS Cuts from Antigravity in 3 quick steps.',
  steps: [
    {
      title: '1. Open LLBS Cuts',
      detail: 'Launch LLBS Cuts on your Mac or Windows PC. It starts a local WebSocket bridge on 127.0.0.1 with a random per-launch security token.',
    },
    {
      title: '2. Copy the MCP config',
      detail: 'Click "Connect AI" in LLBS Cuts’ top bar and click Copy, or paste the snippet below into Antigravity’s MCP settings with your installed server.js path.',
    },
    {
      title: '3. Prompt Antigravity',
      detail: 'Verify the green Connected dot in LLBS Cuts (or click "Test connection"), then ask Antigravity to edit a video.',
    },
  ],
  macPathExample: '/Applications/LLBS Cuts.app/Contents/Resources/dist-mcp/server.js',
  winPathExample: 'C:\\\\Program Files\\\\LLBS Cuts\\\\resources\\\\dist-mcp\\\\server.js',
  prompts: [
    'Open /path/to/video.mp4, trim from 5 seconds to 12 seconds, crop to 9:16, and export to /path/to/out.mp4.',
    'Apply the Fast Reel preset to this video.',
    'Split the clip at 8.5 seconds and delete the second clip.',
    'List my presets tagged "reels" and preview Quick 15s Reel.',
    'Undo the last edit and export the current range.',
  ],
};

export const PRIVACY_CONTENT = {
  title: 'Privacy Policy',
  subtitle: 'Plain language. Zero tracking. Videos never leave your computer.',
  points: [
    {
      heading: '1. Videos stay on your computer',
      body: 'LLBS Cuts processes all video files locally using bundled FFmpeg. Your footage, audio, thumbnails, and exported files are never uploaded to any server.',
    },
    {
      heading: '2. No analytics, cookies, or accounts',
      body: 'Neither the LLBS Cuts desktop app nor this website uses analytics scripts, tracking cookies, telemetry, crash-reporting SDKs, or user accounts.',
    },
    {
      heading: '3. Local logs & crash autosave',
      body: 'Settings, presets, autosaves, and rotating diagnostic logs (max 5 files, 2 MB each) are stored strictly in your local app data folder. Logs redact full video paths to file names only. Nothing is sent anywhere unless you explicitly click Send Feedback and review the email or GitHub issue yourself.',
    },
    {
      heading: '4. The only network request',
      body: 'The desktop app’s sole optional network check is querying GitHub Releases when checking for app updates (failing silently if offline). Update downloads only start after you confirm.',
    },
  ],
};
