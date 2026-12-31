import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clapperboard,
  Cpu,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Lock,
  Mail,
  Mic,
  PenTool,
  Play,
  Sliders,
  Sparkles,
  User,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  CHARACTER_ART_STYLES,
  PRODUCTION_MODES,
  STYLE_CATALOG,
  getCharacterArtStyleById,
  getStyleById,
} from '../shared/catalog.ts';
import {
  STORYCRAFT_ASSETS,
  VECTOR_ART_KITS,
  getVectorAssetPreviewUrl,
} from '../shared/vectorLibrary.ts';
import type { ProductionMode } from '../shared/types.ts';
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts';

type AuthModalMode = 'login' | 'signup' | 'reset';

interface LandingAuthPageProps {
  onEnterLocalDemo?: () => void;
}

interface HeroShowcasePreset {
  id: string;
  engine: 'vector' | 'media';
  engineBadge: string;
  styleCode: string;
  title: string;
  modeLabel: string;
  stageStyle: string;
  shotGrammar: string;
  runtime: string;
  image: string;
  caption: string;
  costNote: string;
}

const HERO_SHOWCASE_PRESETS: HeroShowcasePreset[] = [
  {
    id: 'vector-storycraft',
    engine: 'vector',
    engineBadge: 'Vector SVG · $0 Art Cost',
    styleCode: 'SVG',
    title: 'How One Merchant Outsmarted a Whole Empire',
    modeLabel: 'Vector Character Story',
    stageStyle: '4-Layer Parallax + Living Rig Physics',
    shotGrammar: '01 Parallax Enter → 02 Lantern Prop → 03 Gesture Turn → 04 Coin Payoff',
    runtime: '09:40 · 100+ Rigged SVGs',
    image: '/assets/homepage/vector-svg-engine-demo.webp',
    caption: 'He didn’t bring an army. He brought one ledger and three brass coins.',
    costNote: '$0 image/video spend',
  },
  {
    id: 'storybook-ai',
    engine: 'media',
    engineBadge: 'AI Media · Character-Focused',
    styleCode: 'B2',
    title: 'The Lantern Alley That Only Appears at Dusk',
    modeLabel: 'Moving Storybook',
    stageStyle: 'Sideways Story Scroll + Warm Rim Light',
    shotGrammar: '01 Panorama Scroll → 02 Lantern Beat → 03 Reaction → 04 Wonder Reveal',
    runtime: '14:20 Long-Form · Chaptered',
    image: '/assets/homepage/storyboard-scene-art.webp',
    caption: 'Every window along the alley stayed dark—until the first lantern rose.',
    costNote: 'Locked recurring cast',
  },
  {
    id: 'mystery-doc',
    engine: 'media',
    engineBadge: 'AI Media · Style-Focused',
    styleCode: 'B4',
    title: 'The Midnight Train That Never Stops',
    modeLabel: 'Mystery Documentary',
    stageStyle: 'Progressive Curtain Reveal',
    shotGrammar: '01 Establishing → 02 Clue Insert → 03 Reaction → 04 Twist Reveal',
    runtime: '08:15 · 28 Directed Shots',
    image: getStyleById('B4').previewCardImage,
    caption: 'Rule #2: Never answer the conductor after 3:07 AM.',
    costNote: 'Pure world-style lock',
  },
  {
    id: 'publishing-kit',
    engine: 'media',
    engineBadge: 'Publishing Kit · 1280×720',
    styleCode: 'CTR',
    title: 'The Secret Library Hidden Beneath London',
    modeLabel: 'High-CTR Thumbnail + MP4',
    stageStyle: 'Editorial Rim-Lit Hero Thumbnail',
    shotGrammar: '01 Curiosity Hook → 02 Hero Thumbnail → 03 5 A/B Titles → 04 60fps MP4',
    runtime: '11:42 · Ready to Upload',
    image: '/assets/homepage/thumbnail-hero-art.webp',
    caption: 'Inside the glass hourglass was a date that hadn’t happened yet.',
    costNote: 'Included on both engines',
  },
];

interface ModeVisualShowcase {
  image: string;
  secondaryThumb: string;
  motionTag: string;
  engineSupport: string;
  sampleCaption: string;
  beats: Array<{ code: string; label: string; motion: string }>;
}

const MODE_VISUAL_SHOWCASE: Record<ProductionMode, ModeVisualShowcase> = {
  'animated-visual-essay': {
    image: '/assets/homepage/vector-svg-engine-demo.webp',
    secondaryThumb: getStyleById('A2').previewCardImage,
    motionTag: '2.5D Parallax + Kinetic Diagrams',
    engineSupport: 'Vector SVG ($0) + AI Media',
    sampleCaption: 'Your brain rewrites a memory every single time you play it back.',
    beats: [
      { code: '01', label: 'Visual Hook', motion: 'Fast zoom-in' },
      { code: '02', label: 'Mechanism', motion: 'Layered parallax' },
      { code: '03', label: 'Contrast', motion: 'Split reveal' },
      { code: '04', label: 'Takeaway', motion: 'Clean settle' },
    ],
  },
  'moving-storybook': {
    image: '/assets/homepage/storyboard-scene-art.webp',
    secondaryThumb: getCharacterArtStyleById('storybook-2d').previewCardImage,
    motionTag: 'Lateral Panorama Scroll + Warm Pan',
    engineSupport: 'Vector SVG ($0) + AI Media',
    sampleCaption: 'Two coats, one borrowed lantern, and a street that wasn’t on the map.',
    beats: [
      { code: '01', label: 'Wide World', motion: 'Sideways scroll' },
      { code: '02', label: 'Character Step', motion: 'Parallax walk' },
      { code: '03', label: 'Detail Insert', motion: 'Warm push-in' },
      { code: '04', label: 'Chapter Turn', motion: 'Gentle wipe' },
    ],
  },
  'timeline-scroll-strip': {
    image: '/assets/homepage/storyboard-scene-art.webp',
    secondaryThumb: getCharacterArtStyleById('commuter-stickman').previewCardImage,
    motionTag: '3-Column Side-Scroll Cards + Day Banners',
    engineSupport: 'AI Media (Chained Consistency)',
    sampleCaption: 'Day 1: Pure comfort. Day 14: The forest starts feeling like home.',
    beats: [
      { code: '01', label: 'Day 1 Slide', motion: 'Slide-in card' },
      { code: '02', label: 'Day 2–3 Fill', motion: '3-column frame' },
      { code: '03', label: 'Day 4+ Glide', motion: 'Continuous scroll' },
      { code: '04', label: 'Final Day', motion: 'Payoff settle' },
    ],
  },
  'character-comedy': {
    image: getVectorAssetPreviewUrl('m2-env-01-gaming-bedroom', 'card') || '/assets/homepage/vector-svg-engine-demo.webp',
    secondaryThumb: getCharacterArtStyleById('cartoon-3d-pixar').previewCardImage,
    motionTag: 'Elastic Pop-Ins + Reaction Cuts',
    engineSupport: 'Vector Everyday 50 ($0) + AI Media',
    sampleCaption: 'Wait—you spent the entire rent budget on a glowing digital hat?!',
    beats: [
      { code: '01', label: 'Setup Line', motion: 'Snappy pop-in' },
      { code: '02', label: 'Deadpan Beat', motion: 'Quick punch-in' },
      { code: '03', label: 'Reaction', motion: 'Elastic bounce' },
      { code: '04', label: 'Punchline', motion: 'Whip-pan cut' },
    ],
  },
  'mystery-documentary': {
    image: getStyleById('B4').previewCardImage,
    secondaryThumb: getStyleById('A6').previewCardImage,
    motionTag: 'Curtain Reveal + Evidence Push-In',
    engineSupport: 'Style-Focused AI Media + Vector',
    sampleCaption: 'The ticket stub was stamped 1954. The ink was still wet.',
    beats: [
      { code: '01', label: 'Atmosphere', motion: 'Slow drift' },
      { code: '02', label: 'Clue Insert', motion: 'Spotlight pan' },
      { code: '03', label: 'Tension Hold', motion: 'Micro-zoom' },
      { code: '04', label: 'Twist Frame', motion: 'Curtain reveal' },
    ],
  },
  'high-energy-explainer': {
    image: getStyleById('B6').previewCardImage,
    secondaryThumb: getVectorAssetPreviewUrl('env-04-reading-library', 'card') || '/assets/homepage/vector-svg-engine-demo.webp',
    motionTag: 'Split Comparisons + Stepped Builds',
    engineSupport: 'Vector Diagrams ($0) + AI Media',
    sampleCaption: 'Left: what the market predicted. Right: what happened in 14 minutes.',
    beats: [
      { code: '01', label: 'Bold Claim', motion: 'Snap slide' },
      { code: '02', label: 'A vs B Split', motion: 'Dual wipe' },
      { code: '03', label: 'Step Build', motion: 'Staggered pop' },
      { code: '04', label: 'Scale Payoff', motion: 'Zoom out' },
    ],
  },
  'cinematic-hybrid': {
    image: '/assets/homepage/thumbnail-hero-art.webp',
    secondaryThumb: getStyleById('A8').previewCardImage,
    motionTag: 'Selective Grok / Veo Hero Motion',
    engineSupport: 'AI Media + Selective Video Clips',
    sampleCaption: 'Only the 3 hero moments use AI video—keeping full-episode cost lean.',
    beats: [
      { code: '01', label: 'Hero Clip', motion: 'AI Video 5s' },
      { code: '02', label: '2.5D Hold', motion: 'Parallax pan' },
      { code: '03', label: 'Dramatic Turn', motion: 'AI Video 5s' },
      { code: '04', label: 'Final Frame', motion: 'Cinematic fade' },
    ],
  },
};

const PIPELINE_STEPS = [
  {
    num: '01',
    icon: Sparkles,
    tag: 'Idea or YouTube URL',
    title: 'Concept Studio & Channel Analyzer',
    summary:
      'Start from a rough one-line thought (refine & auto-fill every box in one click) or analyze a reference YouTube channel to lock hook strategy, tone, and channel promise.',
  },
  {
    num: '02',
    icon: PenTool,
    tag: 'Human Spoken English',
    title: 'Script, Cast Bible & SVG Asset Scout',
    summary:
      'Write natural, everyday spoken scripts—never stiff PhD jargon. Choose Style-Focused, Character-Focused, or Vector SVG, with AI scouting matching props & suggesting new ones.',
  },
  {
    num: '03',
    icon: Clapperboard,
    tag: 'Zero Static Frames',
    title: 'Shot-Grammar Director Storyboard',
    summary:
      'Every beat gets a distinct Shot Function, living motion choreography, and Start → Change → End visual progression so characters and props stay in purposeful motion.',
  },
  {
    num: '04',
    icon: Mic,
    tag: 'HeyGen & ElevenLabs',
    title: 'Studio Voiceover & Auto-Sync',
    summary:
      'Generate expressive narration with HeyGen or ElevenLabs, automatically time every shot to your spoken cadence, or drop in your own recorded voice track.',
  },
  {
    num: '05',
    icon: Play,
    tag: '60fps Live Preview',
    title: 'Directed Animatic Approval Gate',
    summary:
      'Scrub a real-time 60fps preview with 4-layer vector parallax, rigged gestures, kinetic captions, selective Grok/Veo hero clips, and exact cost-to-finish transparency.',
  },
  {
    num: '06',
    icon: Download,
    tag: '1280×720 Thumbnail Kit',
    title: 'Final MP4 Render & Publishing Kit',
    summary:
      'Export synchronized 1080p MP4 video, SRT/VTT captions, a high-CTR illustrated YouTube thumbnail (for both Vector & AI episodes), 5 curiosity-gap titles, and chapters.',
  },
];

const VECTOR_HERO_RIG_CARDS = [
  {
    label: 'Narrator',
    pack: 'Storycraft 50',
    img: '/assets/vector-library/previews/cards/characters/01-narrator-teal.webp',
  },
  {
    label: 'Travel Lantern',
    pack: 'Animated Prop',
    img: '/assets/vector-library/previews/cards/props/06-travel-lantern.webp',
  },
  {
    label: 'Hoodie Friend',
    pack: 'Everyday 50',
    img: '/assets/vector-library-everyday/previews/cards/characters/11-hoodie-friend.webp',
  },
  {
    label: 'Skater Capybara',
    pack: 'Meme Mascot',
    img: '/assets/vector-library-everyday/previews/cards/characters/19-skater-capybara.webp',
  },
];

const AI_MEDIA_MINI_CARDS = [
  {
    label: 'Amber Noir',
    tag: 'Style-Focused',
    img: getStyleById('A6').previewCardImage,
  },
  {
    label: 'Hand-Drawn',
    tag: 'Style-Focused',
    img: getStyleById('B2').previewCardImage,
  },
  {
    label: '3D Feature',
    tag: 'Character-Focused',
    img: getCharacterArtStyleById('cartoon-3d-pixar').previewCardImage,
  },
  {
    label: 'Storybook 2D',
    tag: 'Character-Focused',
    img: getCharacterArtStyleById('storybook-2d').previewCardImage,
  },
];

export function LandingAuthPage({ onEnterLocalDemo }: LandingAuthPageProps) {
  const [heroIdx, setHeroIdx] = useState(0);
  const [selectedModeId, setSelectedModeId] = useState<ProductionMode>('animated-visual-essay');
  const [galleryTab, setGalleryTab] = useState<'vector' | 'styles' | 'characters'>('vector');

  // Auth Modal state
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>('signup');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const activeHero = HERO_SHOWCASE_PRESETS[heroIdx] || HERO_SHOWCASE_PRESETS[0];
  const activeProdMode = useMemo(
    () => PRODUCTION_MODES.find((m) => m.id === selectedModeId) || PRODUCTION_MODES[0],
    [selectedModeId]
  );
  const activeModeVisual = MODE_VISUAL_SHOWCASE[activeProdMode.id] || MODE_VISUAL_SHOWCASE['animated-visual-essay'];

  const curatedCharacters = useMemo(() => CHARACTER_ART_STYLES.slice(0, 8), []);
  const curatedStyles = useMemo(() => STYLE_CATALOG.slice(0, 8), []);
  const totalVectorAssets = STORYCRAFT_ASSETS.length;

  const openAuth = (mode: AuthModalMode) => {
    setAuthMode(mode);
    setAuthError(null);
    setAuthNotice(null);
    setAuthOpen(true);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (!supabase || !isSupabaseConfigured) {
      setAuthError(
        'Supabase authentication is not configured in this environment yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel.'
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setAuthError('Please enter your email address.');
      return;
    }

    setAuthBusy(true);
    try {
      if (authMode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        setAuthNotice(
          `Password reset link sent to ${trimmedEmail}. Check your inbox and open the link to set a new password.`
        );
        return;
      }

      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }

      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;
        setAuthOpen(false);
      } else {
        const cleanName = displayName.trim() || trimmedEmail.split('@')[0];
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              display_name: cleanName,
              full_name: cleanName,
            },
          },
        });
        if (error) throw error;
        if (data.session) {
          setAuthOpen(false);
        } else {
          setAuthNotice(
            `Account created for ${trimmedEmail}. Please check your email inbox and click the confirmation link to enter your private studio.`
          );
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div id="top" className="min-h-screen bg-[#FAF9F6] text-[#141416] flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/92 backdrop-blur-md border-b border-[#E6E4DF]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 group">
            <img
              src="/brand/homepage-logo.png"
              alt="Tube Miner"
              className="h-9 w-auto object-contain"
            />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#54534E]">
            <a href="#engines" className="hover:text-[#141416] transition-colors">
              Two Engines
            </a>
            <a href="#showcase" className="hover:text-[#141416] transition-colors">
              Inside Studio
            </a>
            <a href="#modes" className="hover:text-[#141416] transition-colors">
              Motion Modes
            </a>
            <a href="#styles" className="hover:text-[#141416] transition-colors">
              SVG &amp; Style Library
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {!isSupabaseConfigured && onEnterLocalDemo && (
              <button
                type="button"
                onClick={onEnterLocalDemo}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#54534E] hover:text-[#141416] hover:bg-[#EFECE6] transition-colors"
              >
                Local Workspace
              </button>
            )}
            <button
              id="nav-login-btn"
              type="button"
              onClick={() => openAuth('login')}
              className="px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#27272A] hover:bg-[#EFECE6] transition-colors"
            >
              Sign In
            </button>
            <button
              id="nav-signup-btn"
              type="button"
              onClick={() => openAuth('signup')}
              className="px-4 py-2 rounded-lg text-[13px] font-semibold bg-[#141416] hover:bg-[#2A2A2E] text-[#FAF9F6] transition-colors inline-flex items-center gap-1.5"
            >
              Start Free Studio
              <ArrowRight className="w-3.5 h-3.5 text-[#F58216]" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-10 pb-16 lg:pt-14 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-5 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0FAF7] border border-[#BDE4D8] text-[11px] font-mono uppercase tracking-[0.12em] text-[#1D4E4B]">
                <Layers className="w-3.5 h-3.5 text-[#357B78]" />
                Dual-Engine YouTube Animation Studio
              </div>

              <h1 className="font-display text-[36px] sm:text-[48px] leading-[1.05] tracking-[-0.028em] font-bold text-[#141416]">
                Direct animated YouTube videos—at{' '}
                <span className="text-[#1D4E4B]">$0 art cost</span> or{' '}
                <span className="text-[#B85607]">cinematic AI</span>.
              </h1>

              <p className="text-[15px] sm:text-[16px] leading-[1.6] text-[#54534E]">
                Turn a rough idea into a full episode with everyday spoken storytelling, consistent
                characters, synced voiceover, and a high-CTR thumbnail. Produce using our{' '}
                <strong className="text-[#141416] font-semibold">
                  {totalVectorAssets}-Asset Rigged Vector SVG Engine ($0 image/video spend)
                </strong>{' '}
                or our{' '}
                <strong className="text-[#141416] font-semibold">
                  AI Images &amp; Selective Video Engine
                </strong>
                .
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  id="hero-signup-btn"
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="px-6 py-3.5 rounded-xl bg-[#141416] hover:bg-[#2A2A2E] text-[#FAF9F6] text-sm font-semibold inline-flex items-center gap-2 transition-colors shadow-sm"
                >
                  Create Your Studio
                  <ArrowRight className="w-4 h-4 text-[#F58216]" />
                </button>
                <button
                  id="hero-login-btn"
                  type="button"
                  onClick={() => openAuth('login')}
                  className="px-5 py-3.5 rounded-xl bg-white hover:bg-[#F3F1EC] border border-[#DDD9D0] text-[#141416] text-sm font-semibold transition-colors"
                >
                  Sign In
                </button>
              </div>

              {/* Flagship AI Model Strip */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-mono text-[#6E6D68]">
                <span className="inline-flex items-center gap-1 text-[#1D4E4B] font-semibold">
                  <Cpu className="w-3.5 h-3.5 text-[#357B78]" />
                  Flagship SVG &amp; Story AI:
                </span>
                <span>Claude Sonnet 5.5</span>
                <span>·</span>
                <span>GPT-6.2 Astra</span>
                <span>·</span>
                <span>Gemini 3.1 Pro</span>
              </div>

              {/* Live Accurate Telemetry Row */}
              <div className="grid grid-cols-3 gap-4 pt-5 border-t border-[#E6E4DF]">
                <div>
                  <div className="font-mono text-lg font-bold text-[#1D4E4B]">$0 / vid</div>
                  <div className="text-[11px] text-[#6E6D68] mt-0.5">
                    Vector SVG Engine ({totalVectorAssets} rigs)
                  </div>
                </div>
                <div>
                  <div className="font-mono text-lg font-bold text-[#141416]">
                    {STYLE_CATALOG.length + CHARACTER_ART_STYLES.length} Styles
                  </div>
                  <div className="text-[11px] text-[#6E6D68] mt-0.5">
                    {STYLE_CATALOG.length} World + {CHARACTER_ART_STYLES.length} Character
                  </div>
                </div>
                <div>
                  <div className="font-mono text-lg font-bold text-[#B85607]">60fps MP4</div>
                  <div className="text-[11px] text-[#6E6D68] mt-0.5">
                    + 1280×720 Thumbnail Kit
                  </div>
                </div>
              </div>
            </div>

            {/* Right Interactive Director Monitor */}
            <div className="lg:col-span-7">
              <div className="bg-[#141416] rounded-2xl border border-[#2B2B30] shadow-[0_24px_60px_rgba(20,20,22,0.16)] overflow-hidden">
                {/* Monitor Top Bar */}
                <div className="px-4 py-2.5 bg-[#1B1B1F] border-b border-[#2A2A30] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#E5484D]/80" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#F58216]/80" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#30A46C]/80" />
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA] truncate ml-1">
                      LIVE STUDIO STAGE · {activeHero.modeLabel}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[10px] px-2.5 py-0.5 rounded-full font-semibold shrink-0 ${
                      activeHero.engine === 'vector'
                        ? 'bg-[#357B78]/25 text-[#7CE5D8] border border-[#357B78]/50'
                        : 'bg-[#F58216]/20 text-[#FDBA74] border border-[#F58216]/40'
                    }`}
                  >
                    {activeHero.engineBadge}
                  </span>
                </div>

                {/* 16:9 Live Preview Stage */}
                <div className="relative aspect-[16/9] bg-[#0B0B0D] overflow-hidden">
                  <img
                    key={activeHero.id}
                    src={activeHero.image}
                    alt={activeHero.title}
                    className="w-full h-full object-cover transition-all duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/25" />

                  {/* Top Overlay Chips */}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/65 backdrop-blur-sm border border-white/15 font-mono text-[10px] text-white">
                      <Film className="w-3 h-3 text-[#F58216]" />
                      {activeHero.stageStyle}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/65 backdrop-blur-sm border border-white/15 font-mono text-[10px] text-[#E4E4E7]">
                      <Volume2 className="w-3 h-3 text-[#7CE5D8]" />
                      {activeHero.runtime}
                    </span>
                  </div>

                  {/* Bottom Kinetic Caption Preview */}
                  <div className="absolute bottom-4 left-4 right-4 flex flex-col items-center text-center gap-2">
                    <div className="px-4 py-1.5 rounded-lg bg-black/80 backdrop-blur-sm border border-white/15 text-white text-xs sm:text-sm font-semibold tracking-tight max-w-[92%] shadow-lg">
                      “{activeHero.caption}”
                    </div>
                  </div>
                </div>

                {/* Shot Grammar + Timeline Bar */}
                <div className="px-4 py-3 bg-[#18181C] border-t border-[#2A2A30] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-white truncate">
                      {activeHero.title}
                    </div>
                    <div className="font-mono text-[10px] text-[#7CE5D8]">
                      {activeHero.costNote}
                    </div>
                  </div>
                  <div className="font-mono text-[10px] text-[#A1A1AA] truncate">
                    {activeHero.shotGrammar}
                  </div>

                  {/* Interactive Demo Switcher */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    {HERO_SHOWCASE_PRESETS.map((preset, idx) => {
                      const active = idx === heroIdx;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setHeroIdx(idx)}
                          className={`group text-left rounded-lg overflow-hidden border transition-all ${
                            active
                              ? preset.engine === 'vector'
                                ? 'border-[#5EEAD4] ring-1 ring-[#5EEAD4]/50 bg-[#162928]'
                                : 'border-[#F58216] ring-1 ring-[#F58216]/50 bg-[#26211B]'
                              : 'border-[#2D2D33] bg-[#202025] hover:border-[#4A4A52]'
                          }`}
                        >
                          <div className="aspect-[16/9] overflow-hidden bg-black relative">
                            <img
                              src={preset.image}
                              alt={preset.modeLabel}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <span
                              className={`absolute top-1 left-1 px-1.5 py-0.5 rounded font-mono text-[8px] font-bold ${
                                preset.engine === 'vector'
                                  ? 'bg-[#1D4E4B]/90 text-[#A7F3D0]'
                                  : 'bg-black/75 text-[#FDBA74]'
                              }`}
                            >
                              {preset.styleCode}
                            </span>
                          </div>
                          <div className="px-2 py-1.5">
                            <div className="text-[10px] font-semibold text-white truncate">
                              {preset.modeLabel}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: TWO DEDICATED ENGINES COMPARISON */}
        <section id="engines" className="border-y border-[#E6E4DF] bg-white">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div className="max-w-2xl">
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#1D4E4B] font-semibold">
                  Two Production Engines · One Private Dashboard
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#141416] mt-1.5">
                  Choose $0-art rigged Vector SVG animation or rich AI Images &amp; Video.
                </h2>
              </div>
              <p className="text-sm text-[#6E6D68] max-w-md">
                Run multiple channels side by side in one organized sidebar—color-tagged by engine
                so every episode uses the exact pipeline that fits its niche and budget.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Engine 1: Vector & Character SVG Animation */}
              <div className="rounded-2xl border-2 border-[#BCE3DA] bg-gradient-to-b from-[#F4FBF9] to-white overflow-hidden shadow-sm flex flex-col">
                <div className="p-5 sm:p-6 pb-4 flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1D4E4B] text-white font-mono text-[10px] font-bold uppercase tracking-wider">
                      <Zap className="w-3 h-3 text-[#7CE5D8]" />
                      New · Vector SVG Engine
                    </span>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#141416] mt-2.5">
                      Vector &amp; Character SVG Animation
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#455653] mt-1 leading-relaxed">
                      Zero AI image or video generation fees. Animate pre-rigged storybook,
                      stickman, gaming, and mascot SVGs in constant living motion—or generate new
                      custom SVGs on demand.
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-2xl font-bold text-[#1D4E4B]">$0</div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#357B78]">
                      Art Cost
                    </div>
                  </div>
                </div>

                {/* Main Visual */}
                <div className="px-5 sm:px-6">
                  <div className="rounded-xl overflow-hidden border border-[#CDE9E2] bg-[#FAF6EE] aspect-[16/9] relative">
                    <img
                      src="/assets/homepage/vector-svg-engine-demo.webp"
                      alt="Vector SVG Engine Demo"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-[#1D4E4B]/90 backdrop-blur-sm text-white font-mono text-[10px] font-semibold">
                        4-Layer Parallax · Breathing · Gestures · Prop Physics
                      </span>
                    </div>
                  </div>

                  {/* 4 Real Vector Library Rig Cards */}
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    {VECTOR_HERO_RIG_CARDS.map((card) => (
                      <div
                        key={card.label}
                        className="rounded-lg bg-white border border-[#DCEEE9] p-1.5 text-center"
                      >
                        <div className="aspect-square rounded-md bg-[#FAF8F2] overflow-hidden flex items-center justify-center">
                          <img
                            src={card.img}
                            alt={card.label}
                            className="w-full h-full object-contain p-1"
                          />
                        </div>
                        <div className="text-[10px] font-semibold text-[#141416] truncate mt-1">
                          {card.label}
                        </div>
                        <div className="text-[9px] text-[#357B78] truncate">{card.pack}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Feature Checklist */}
                <div className="p-5 sm:p-6 pt-4 mt-auto space-y-2.5">
                  {[
                    `${totalVectorAssets} pre-made rigged SVGs across 6 Art Kits (Storycraft 50 + Everyday & Meme 50)`,
                    'AI Asset Scout auto-matches library props & suggests custom characters/props to generate',
                    'Bespoke SVG creation powered by Claude Sonnet 5.5, GPT-6.2 Astra & Gemini 3.1 Pro—saved to your private library',
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-2 text-xs text-[#273835]">
                      <Check className="w-4 h-4 text-[#1D4E4B] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Engine 2: Generated Images & Video */}
              <div className="rounded-2xl border border-[#E6DFD3] bg-gradient-to-b from-[#FDF8F1] to-white overflow-hidden shadow-sm flex flex-col">
                <div className="p-5 sm:p-6 pb-4 flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#141416] text-white font-mono text-[10px] font-bold uppercase tracking-wider">
                      <ImageIcon className="w-3 h-3 text-[#F58216]" />
                      Cinematic · AI Media Engine
                    </span>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#141416] mt-2.5">
                      Generated Images &amp; Selective Video
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#54534E] mt-1 leading-relaxed">
                      Pick a pure <strong className="text-[#141416]">Style-Focused</strong> world
                      route or a locked <strong className="text-[#141416]">Character-Focused</strong>{' '}
                      cast route—zero style cross-contamination—with selective AI hero video clips.
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-2xl font-bold text-[#B85607]">
                      {STYLE_CATALOG.length + CHARACTER_ART_STYLES.length}
                    </div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#8C6D4F]">
                      Art Presets
                    </div>
                  </div>
                </div>

                {/* Main Visual */}
                <div className="px-5 sm:px-6">
                  <div className="rounded-xl overflow-hidden border border-[#EAE0D0] bg-[#141416] aspect-[16/9] relative">
                    <img
                      src="/assets/presets/cards/engine-generated-media.webp"
                      alt="Generated Images and Video Engine"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-black/80 backdrop-blur-sm text-white font-mono text-[10px] font-semibold">
                        Style-Focused OR Character-Focused · Selective Grok / Veo Clips
                      </span>
                    </div>
                  </div>

                  {/* 4 Real Style / Character Cards */}
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    {AI_MEDIA_MINI_CARDS.map((card) => (
                      <div
                        key={card.label}
                        className="rounded-lg bg-white border border-[#EAE4D9] p-1.5 text-center"
                      >
                        <div className="aspect-square rounded-md bg-[#141416] overflow-hidden">
                          <img
                            src={card.img}
                            alt={card.label}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="text-[10px] font-semibold text-[#141416] truncate mt-1">
                          {card.label}
                        </div>
                        <div className="text-[9px] text-[#B85607] truncate">{card.tag}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Feature Checklist */}
                <div className="p-5 sm:p-6 pt-4 mt-auto space-y-2.5">
                  {[
                    `${STYLE_CATALOG.length} Visual Styles (A1–E6) for rich atmospheric worlds + ${CHARACTER_ART_STYLES.length} Character Art Styles`,
                    'Dedicated Style-Focused vs. Character-Focused routes so your world aesthetic never clashes',
                    'Selective Grok / Veo AI video clips reserved for key hero moments with exact cost telemetry',
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-2 text-xs text-[#3F3E3A]">
                      <Check className="w-4 h-4 text-[#B85607] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: INSIDE THE CREATOR COMMAND CENTER (VISUAL PRODUCT PROOF) */}
        <section id="showcase" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#B85607] font-semibold">
                Inside Your Workspace
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#141416] mt-1.5">
                Built to feel like a real animation desk—not a wall of prompts.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => openAuth('signup')}
              className="self-start md:self-auto px-4 py-2.5 rounded-xl bg-[#141416] hover:bg-[#2A2A2E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              Open Your Private Desk
              <ArrowRight className="w-3.5 h-3.5 text-[#F58216]" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 7 Cols: Live Studio Workspace Mockup (Real HTML Chrome + Real WebP Art) */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E6E4DF] overflow-hidden shadow-sm flex flex-col">
              <div className="px-5 py-4 border-b border-[#ECEAE4] flex items-center justify-between gap-3 bg-[#FAF9F6]">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E6D68]">
                    Unified Episode Workspace
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#141416]">
                    Organized channels, living cast rigs &amp; visual storyboard
                  </h3>
                </div>
                <div className="hidden sm:flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full bg-[#EBF7F4] border border-[#BDE4D8] text-[#1D4E4B] font-mono text-[10px] font-semibold">
                    Vector SVG
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#FFF4E8] border border-[#F3D2AE] text-[#B85607] font-mono text-[10px] font-semibold">
                    AI Media
                  </span>
                </div>
              </div>

              {/* Clean Realistic Studio Frame */}
              <div className="p-4 sm:p-5 bg-[#F4F2EC] flex-1">
                <div className="rounded-xl border border-[#DDD9D0] bg-white overflow-hidden shadow-xs">
                  <div className="grid grid-cols-12">
                    {/* Mini Organized Sidebar */}
                    <div className="hidden sm:flex sm:col-span-3 flex-col border-r border-[#ECEAE4] bg-[#FAF9F6] p-2.5 gap-2">
                      <div className="font-mono text-[9px] uppercase tracking-wider text-[#8E8E93] font-bold">
                        Channels
                      </div>
                      <div className="p-2 rounded-lg bg-[#EBF7F4] border border-[#BDE4D8]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-[#141416] truncate">
                            History Bites
                          </span>
                          <span className="w-1.5 h-1.5 rounded-full bg-[#357B78]" />
                        </div>
                        <div className="font-mono text-[8px] text-[#1D4E4B] mt-0.5">
                          VECTOR · 4 EPS
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-[#ECEAE4]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-[#141416] truncate">
                            Dusk Tales
                          </span>
                          <span className="w-1.5 h-1.5 rounded-full bg-[#F58216]" />
                        </div>
                        <div className="font-mono text-[8px] text-[#B85607] mt-0.5">
                          AI MEDIA · 6 EPS
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-[#ECEAE4]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-[#141416] truncate">
                            Everyday Skits
                          </span>
                          <span className="w-1.5 h-1.5 rounded-full bg-[#357B78]" />
                        </div>
                        <div className="font-mono text-[8px] text-[#1D4E4B] mt-0.5">
                          VECTOR · 9 EPS
                        </div>
                      </div>
                    </div>

                    {/* Central Stage */}
                    <div className="col-span-12 sm:col-span-6 p-3 bg-[#141416] flex flex-col justify-between gap-2.5">
                      <div className="aspect-[16/9] rounded-lg overflow-hidden border border-[#2C2C32] relative">
                        <img
                          src="/assets/homepage/storyboard-scene-art.webp"
                          alt="Studio preview stage"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/75 font-mono text-[9px] text-white">
                          SHOT 03 · 00:18 / 08:40
                        </div>
                      </div>
                      {/* Waveform bar */}
                      <div className="px-2 py-1.5 rounded-md bg-[#1D1D22] border border-[#2C2C32] flex items-center gap-2">
                        <Play className="w-3 h-3 text-[#F58216] shrink-0" />
                        <div className="flex-1 flex items-center gap-0.5 h-4">
                          {[35, 68, 92, 48, 80, 62, 100, 54, 40, 86, 70, 45, 95, 64, 52, 76, 38, 84].map(
                            (h, i) => (
                              <span
                                key={i}
                                style={{ height: `${h}%` }}
                                className={`flex-1 rounded-full ${
                                  i < 9 ? 'bg-[#F58216]' : 'bg-[#3F3F46]'
                                }`}
                              />
                            )
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right Cast & Rig Inspector */}
                    <div className="hidden sm:flex sm:col-span-3 flex-col border-l border-[#ECEAE4] bg-[#FAF9F6] p-2.5 gap-2">
                      <div className="font-mono text-[9px] uppercase tracking-wider text-[#8E8E93] font-bold">
                        Cast &amp; Props
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="rounded-md bg-white border border-[#E6E4DF] p-1">
                          <img
                            src="/assets/vector-library/previews/cards/characters/02-merchant-ochre.webp"
                            alt="Merchant rig"
                            className="w-full aspect-square object-contain"
                          />
                        </div>
                        <div className="rounded-md bg-white border border-[#E6E4DF] p-1">
                          <img
                            src="/assets/vector-library/previews/cards/props/06-travel-lantern.webp"
                            alt="Lantern prop"
                            className="w-full aspect-square object-contain"
                          />
                        </div>
                      </div>
                      <div className="p-2 rounded-md bg-white border border-[#E6E4DF] text-[9px] text-[#54534E] leading-snug">
                        <div className="font-semibold text-[#1D4E4B]">AI Asset Scout</div>
                        Matched 4 library props + 1 custom SVG ready.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3 Value Pillars under Workspace */}
              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#ECEAE4] border-t border-[#ECEAE4] bg-white">
                <div className="p-4">
                  <div className="text-xs font-bold text-[#141416]">Concept Studio</div>
                  <p className="text-[11px] text-[#6E6D68] mt-1 leading-relaxed">
                    Type a rough idea, hit Refine, and auto-fill channel promise, hooks, and tone.
                  </p>
                </div>
                <div className="p-4">
                  <div className="text-xs font-bold text-[#141416]">Everyday Spoken Scripts</div>
                  <p className="text-[11px] text-[#6E6D68] mt-1 leading-relaxed">
                    Built-in voice guardrails keep narration natural and relatable—never PhD essays.
                  </p>
                </div>
                <div className="p-4">
                  <div className="text-xs font-bold text-[#141416]">Click-to-Enlarge Cast</div>
                  <p className="text-[11px] text-[#6E6D68] mt-1 leading-relaxed">
                    Inspect characters &amp; props full-size before locking your storyboard.
                  </p>
                </div>
              </div>
            </div>

            {/* Right 5 Cols: High-CTR YouTube Publishing Kit Showcase */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6E4DF] overflow-hidden shadow-sm flex flex-col">
              <div className="px-5 py-4 border-b border-[#ECEAE4] flex items-center justify-between gap-2 bg-[#FAF9F6]">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#B85607] font-semibold">
                    Every Episode Ships Ready to Publish
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#141416]">
                    High-CTR Thumbnail &amp; Publishing Kit
                  </h3>
                </div>
                <Wand2 className="w-4 h-4 text-[#F58216] shrink-0" />
              </div>

              <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                {/* Real 16:9 High-CTR Thumbnail Artwork */}
                <div className="rounded-xl overflow-hidden border border-[#E6E4DF] shadow-md relative aspect-[16/9] bg-[#141416] group">
                  <img
                    src="/assets/homepage/thumbnail-hero-art.webp"
                    alt="High-CTR Illustrated YouTube Thumbnail"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                  />
                  <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 backdrop-blur-sm font-mono text-[10px] font-bold text-[#FDBA74] border border-white/15">
                    1280 × 720 · AI ILLUSTRATED
                  </div>
                  <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-black/85 font-mono text-[11px] font-bold text-white">
                    11:42
                  </div>
                </div>

                {/* Clean Real HTML Publishing Kit Cards */}
                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#ECEAE4]">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#6E6D68] mb-1.5">
                      <span>Curiosity-Gap A/B Titles</span>
                      <span className="text-[#1D4E4B] font-bold">5 Generated</span>
                    </div>
                    <div className="space-y-1 text-xs font-medium text-[#141416]">
                      <div className="truncate">
                        1. The Forbidden Hourglass Hidden Under London
                      </div>
                      <div className="truncate text-[#6E6D68]">
                        2. Why Nobody Opens This Vault After Midnight
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#F4FBF9] border border-[#CDE9E2]">
                      <div className="font-mono text-[10px] uppercase text-[#1D4E4B] font-bold">
                        Both Engines
                      </div>
                      <div className="text-[11px] text-[#35524E] mt-0.5">
                        Premium image thumbnail even on $0 Vector episodes
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FFF8F1] border border-[#F3DEC4]">
                      <div className="font-mono text-[10px] uppercase text-[#B85607] font-bold">
                        Export Bundle
                      </div>
                      <div className="text-[11px] text-[#5C442E] mt-0.5">
                        1080p 60fps MP4 + SRT/VTT + Chapters
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: INTERACTIVE MOTION ARCHITECTURE (UPGRADED WITH VISUAL STAGE!) */}
        <section id="modes" className="border-y border-[#E6E4DF] bg-white">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#B85607] font-semibold">
                  Motion Architecture
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#141416] mt-1.5">
                  Six Production Modes that keep every scene alive.
                </h2>
              </div>
              <p className="text-sm text-[#6E6D68] max-w-md">
                Click any mode to preview its visual framing, shot-beat cadence, and camera grammar.
                Zero frozen 3-second slides—every beat moves with your narration.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Mode Selector Column */}
              <div className="lg:col-span-5 space-y-2">
                {PRODUCTION_MODES.map((mode) => {
                  const selected = mode.id === activeProdMode.id;
                  const visual = MODE_VISUAL_SHOWCASE[mode.id];
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setSelectedModeId(mode.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center gap-3.5 ${
                        selected
                          ? 'bg-[#141416] border-[#141416] text-white shadow-md'
                          : 'bg-[#FAF9F6] border-[#E6E4DF] hover:border-[#CBC7BE] text-[#141416]'
                      }`}
                    >
                      {/* Mini Visual Thumbnail on Each Mode Button */}
                      <div className="w-16 h-11 rounded-lg overflow-hidden shrink-0 border border-black/15 bg-black">
                        <img
                          src={visual.image}
                          alt={mode.label}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm truncate">{mode.label}</span>
                          <span
                            className={`font-mono text-[9px] px-2 py-0.5 rounded-full shrink-0 ${
                              selected
                                ? 'bg-[#F58216]/25 text-[#FDBA74]'
                                : 'bg-white border border-[#E6E4DF] text-[#6E6D68]'
                            }`}
                          >
                            {mode.costProfile}
                          </span>
                        </div>
                        <p
                          className={`text-[11px] mt-0.5 truncate ${
                            selected ? 'text-[#A1A1AA]' : 'text-[#6E6D68]'
                          }`}
                        >
                          {visual.motionTag}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Panel: VISUAL MOTION PREVIEW STAGE + SPECS */}
              <div className="lg:col-span-7 bg-[#FAF9F6] border border-[#E6E4DF] rounded-2xl overflow-hidden shadow-sm">
                {/* Visual Stage Header */}
                <div className="relative aspect-[16/9] bg-[#141416] overflow-hidden">
                  <img
                    key={activeProdMode.id}
                    src={activeModeVisual.image}
                    alt={activeProdMode.label}
                    className="w-full h-full object-cover transition-all duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/30" />

                  {/* Top Badges */}
                  <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/75 backdrop-blur-sm border border-white/15 font-mono text-[10px] font-semibold text-[#FDBA74]">
                      <Sliders className="w-3 h-3 text-[#F58216]" />
                      {activeModeVisual.motionTag}
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-[#1D4E4B]/90 backdrop-blur-sm border border-[#7CE5D8]/30 font-mono text-[10px] font-semibold text-[#CCFBF1]">
                      {activeModeVisual.engineSupport}
                    </span>
                  </div>

                  {/* Floating Secondary Style Inset */}
                  <div className="hidden sm:block absolute bottom-14 right-3 w-28 aspect-[16/9] rounded-lg overflow-hidden border-2 border-white/70 shadow-lg">
                    <img
                      src={activeModeVisual.secondaryThumb}
                      alt="Alternate style frame"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Bottom Live Caption & Title */}
                  <div className="absolute bottom-3 left-3 right-3 sm:right-36">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#FDBA74]">
                      {activeProdMode.badge}
                    </div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
                      {activeProdMode.label}
                    </h3>
                    <p className="text-xs text-[#E4E4E7] mt-1 line-clamp-1">
                      “{activeModeVisual.sampleCaption}”
                    </p>
                  </div>
                </div>

                {/* 4-Beat Visual Shot Progression Strip */}
                <div className="px-5 py-3.5 bg-[#18181C] border-b border-[#2A2A30]">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-[#A1A1AA] mb-2">
                    How a 12-Second Sequence Moves (Start → Change → End)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {activeModeVisual.beats.map((beat) => (
                      <div
                        key={beat.code}
                        className="px-2.5 py-2 rounded-lg bg-[#232329] border border-[#32323A]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold text-[#F58216]">
                            {beat.code}
                          </span>
                          <span className="font-mono text-[9px] text-[#7CE5D8]">{beat.motion}</span>
                        </div>
                        <div className="text-[11px] font-semibold text-white mt-0.5 truncate">
                          {beat.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Compact Director Telemetry Below */}
                <div className="p-5 sm:p-6 space-y-4">
                  <p className="text-sm text-[#4A4945] leading-relaxed">
                    {activeProdMode.description}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-white border border-[#ECEAE4]">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#8E8E93]">
                        Editing Rhythm &amp; Pacing
                      </div>
                      <p className="text-xs text-[#27272A] mt-1 leading-relaxed">
                        {activeProdMode.editingBehavior}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white border border-[#ECEAE4]">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#8E8E93]">
                        Director Camera Grammar
                      </div>
                      <p className="text-xs text-[#27272A] mt-1 leading-relaxed">
                        {activeProdMode.directorRules}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {activeProdMode.preferredStageStyles.map((styleName) => (
                        <span
                          key={styleName}
                          className="px-2.5 py-1 rounded-full bg-[#FFF7ED] border border-[#F3DEC4] font-mono text-[10px] font-semibold text-[#9A4705]"
                        >
                          {styleName.replace(/-/g, ' ')}
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => openAuth('signup')}
                      className="text-xs font-semibold text-[#141416] hover:text-[#B85607] inline-flex items-center gap-1 transition-colors"
                    >
                      Try this mode
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: 6-STAGE DIRECTED PIPELINE */}
        <section id="pipeline" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#B85607] font-semibold">
                End-to-End Creator Workflow
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#141416] mt-1.5">
                Six clear stages from raw thought to published YouTube video.
              </h2>
            </div>
            <p className="text-sm text-[#6E6D68] max-w-md">
              Every stage stays editable and transparent—approve your script, cast, storyboard, and
              animatic before exporting.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PIPELINE_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className="bg-white rounded-2xl border border-[#E6E4DF] p-5 hover:border-[#CBC7BE] transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3.5">
                      <div className="inline-flex items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-[#FAF9F6] border border-[#E6E4DF] flex items-center justify-center text-[#141416]">
                          <Icon className="w-4 h-4 text-[#B85607]" />
                        </span>
                        <span className="font-mono text-xs font-bold text-[#B85607]">
                          {step.num}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-[#FAF9F6] border border-[#ECEAE4] text-[#6E6D68]">
                        {step.tag}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-[#141416] leading-snug">
                      {step.title}
                    </h3>
                    <p className="text-xs leading-[1.6] text-[#6E6D68] mt-2">{step.summary}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION 6: 3-TAB STYLE & VECTOR SVG LIBRARY GALLERY */}
        <section id="styles" className="border-t border-[#E6E4DF] bg-white">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#1D4E4B] font-semibold">
                  Built-In Asset &amp; Style Library
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#141416] mt-1.5">
                  {VECTOR_ART_KITS.length} Vector SVG Kits, {STYLE_CATALOG.length} World Styles
                  &amp; {CHARACTER_ART_STYLES.length} Character Styles.
                </h2>
              </div>

              <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#FAF9F6] border border-[#E6E4DF] self-start gap-1">
                <button
                  type="button"
                  onClick={() => setGalleryTab('vector')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    galleryTab === 'vector'
                      ? 'bg-[#1D4E4B] text-white'
                      : 'text-[#54534E] hover:text-[#141416]'
                  }`}
                >
                  Vector SVG Kits ({VECTOR_ART_KITS.length} · {totalVectorAssets} Assets)
                </button>
                <button
                  type="button"
                  onClick={() => setGalleryTab('styles')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    galleryTab === 'styles'
                      ? 'bg-[#141416] text-white'
                      : 'text-[#54534E] hover:text-[#141416]'
                  }`}
                >
                  Visual Styles ({STYLE_CATALOG.length})
                </button>
                <button
                  type="button"
                  onClick={() => setGalleryTab('characters')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    galleryTab === 'characters'
                      ? 'bg-[#141416] text-white'
                      : 'text-[#54534E] hover:text-[#141416]'
                  }`}
                >
                  Character Styles ({CHARACTER_ART_STYLES.length})
                </button>
              </div>
            </div>

            {galleryTab === 'vector' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {VECTOR_ART_KITS.map((kit) => {
                  const envPreview = getVectorAssetPreviewUrl(kit.defaultEnvironmentId, 'card');
                  const charPreview1 = getVectorAssetPreviewUrl(kit.defaultCharacterIds[0], 'card');
                  const charPreview2 = getVectorAssetPreviewUrl(kit.defaultCharacterIds[1], 'card');
                  return (
                    <div
                      key={kit.id}
                      className="group rounded-2xl overflow-hidden bg-[#FAF9F6] border border-[#E6E4DF] hover:border-[#357B78] transition-all flex flex-col"
                    >
                      <div className="aspect-[16/10] relative overflow-hidden bg-[#F6F1E5] border-b border-[#ECEAE4]">
                        {envPreview && (
                          <img
                            src={envPreview}
                            alt={kit.label}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        )}
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#1D4E4B]/90 text-white font-mono text-[10px] font-semibold">
                          {kit.badge}
                        </span>
                        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-white/90 text-[#1D4E4B] font-mono text-[10px] font-bold">
                          $0 Art Cost
                        </span>
                        {/* Floating Rigged Character Mini Badges */}
                        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                          {charPreview1 && (
                            <div className="w-11 h-11 rounded-lg bg-white/95 border border-[#DCEEE9] p-1 shadow-sm">
                              <img
                                src={charPreview1}
                                alt="Kit character 1"
                                className="w-full h-full object-contain"
                              />
                            </div>
                          )}
                          {charPreview2 && (
                            <div className="w-11 h-11 rounded-lg bg-white/95 border border-[#DCEEE9] p-1 shadow-sm">
                              <img
                                src={charPreview2}
                                alt="Kit character 2"
                                className="w-full h-full object-contain"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-[#141416]">{kit.label}</h3>
                            <span className="font-mono text-[10px] uppercase text-[#357B78] font-semibold">
                              {kit.motionPersonality}
                            </span>
                          </div>
                          <p className="text-xs text-[#6E6D68] mt-1.5 leading-relaxed line-clamp-2">
                            {kit.description}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 mt-3 pt-2.5 border-t border-[#ECEAE4]">
                          {[
                            kit.palette.background,
                            kit.palette.surface,
                            kit.palette.ink,
                            kit.palette.accent,
                          ].map((hex, i) => (
                            <span
                              key={`${kit.id}-${i}`}
                              style={{ backgroundColor: hex }}
                              className="w-4 h-4 rounded-full border border-black/15"
                            />
                          ))}
                          <span className="ml-auto font-mono text-[10px] text-[#6E6D68]">
                            + Custom AI SVGs
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : galleryTab === 'styles' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {curatedStyles.map((style) => (
                  <div
                    key={style.id}
                    className="group rounded-xl overflow-hidden bg-[#FAF9F6] border border-[#E6E4DF] hover:border-[#F58216] transition-all"
                  >
                    <div className="aspect-[16/10] bg-[#141416] overflow-hidden relative">
                      <img
                        src={style.previewCardImage}
                        alt={style.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 font-mono text-[10px] font-bold text-white">
                        {style.code}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <div className="text-sm font-semibold text-[#141416] truncate">
                        {style.name}
                      </div>
                      <p className="text-[11px] text-[#6E6D68] mt-1 line-clamp-2 leading-relaxed">
                        {style.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {curatedCharacters.map((preset) => (
                  <div
                    key={preset.id}
                    className="group rounded-xl overflow-hidden bg-[#FAF9F6] border border-[#E6E4DF] hover:border-[#F58216] transition-all"
                  >
                    <div className="aspect-[16/10] bg-[#141416] overflow-hidden relative">
                      <img
                        src={preset.previewCardImage}
                        alt={preset.label}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 font-mono text-[10px] text-white">
                        {preset.badge}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <div className="text-sm font-semibold text-[#141416] truncate">
                        {preset.label}
                      </div>
                      <p className="text-[11px] text-[#6E6D68] mt-1 line-clamp-2 leading-relaxed">
                        {preset.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* CLOSING CTA BANNER */}
        <section className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16">
          <div className="rounded-3xl bg-[#141416] text-[#FAF9F6] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8 relative overflow-hidden">
            <div className="max-w-2xl space-y-3 relative z-10">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#7CE5D8]">
                <Clapperboard className="w-3.5 h-3.5" />
                Private Multi-Channel Cloud Studio
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
                Launch your next animated channel—starting today.
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                Every account includes an isolated cloud workspace for your channels, custom
                AI-generated SVG library, voiceovers, storyboards, and high-CTR publishing kits.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0 relative z-10">
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="px-6 py-3.5 rounded-xl bg-[#F58216] hover:bg-[#E0730E] text-[#141416] font-bold text-sm inline-flex items-center gap-2 transition-colors"
              >
                Create Free Account
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-colors"
              >
                Sign In
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E6E4DF] bg-[#FAF9F6]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-7 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6E6D68]">
          <div className="flex items-center gap-2.5">
            <img
              src="/brand/homepage-logo.png"
              alt="Tube Miner"
              className="h-6 w-auto object-contain opacity-90"
            />
            <span>·</span>
            <span>Dual-Engine AI &amp; Vector SVG YouTube Studio</span>
          </div>
          <div className="font-mono text-[11px]">
            Claude Sonnet 5.5 · GPT-6.2 Astra · Gemini 3.1 Pro · HeyGen · Grok / Veo · Supabase
          </div>
        </div>
      </footer>

      {/* Premium Email Auth Modal (Sign In / Create Account / Reset Password) */}
      {authOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E6E4DF] rounded-2xl overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.22)]">
            <div className="px-6 py-5 bg-[#FAF9F6] border-b border-[#ECEAE4] flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <img
                    src="/brand/favicon-tube.png"
                    alt="Tube Miner"
                    className="w-6 h-6 rounded-md object-contain"
                  />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B85607]">
                    Tube Miner Studio Access
                  </span>
                </div>
                <h2 className="font-display text-xl font-bold text-[#141416] mt-2">
                  {authMode === 'login'
                    ? 'Welcome back to your studio'
                    : authMode === 'signup'
                      ? 'Create your private studio'
                      : 'Reset your password'}
                </h2>
                <p className="text-xs text-[#6E6D68] mt-1">
                  {authMode === 'login'
                    ? 'Sign in with your email to access your saved channels and episodes.'
                    : authMode === 'signup'
                      ? 'Each account gets an isolated cloud workspace for your projects and assets.'
                      : 'Enter your account email and we will send a password reset link.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthOpen(false)}
                className="p-1.5 rounded-lg text-[#6E6D68] hover:text-[#141416] hover:bg-[#EFECE6]"
                aria-label="Close authentication modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="p-6 space-y-4">
              {authMode !== 'reset' && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3F1EC] border border-[#E6E4DF]">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                      authMode === 'signup'
                        ? 'bg-white text-[#141416] shadow-xs'
                        : 'text-[#6E6D68] hover:text-[#141416]'
                    }`}
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                      authMode === 'login'
                        ? 'bg-white text-[#141416] shadow-xs'
                        : 'text-[#6E6D68] hover:text-[#141416]'
                    }`}
                  >
                    Sign In
                  </button>
                </div>
              )}

              {authError && (
                <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] leading-snug">
                  {authError}
                </div>
              )}

              {authNotice && (
                <div className="px-3.5 py-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534] leading-snug flex items-start gap-2">
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#15803D]" />
                  <span>{authNotice}</span>
                </div>
              )}

              {authMode === 'signup' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-display-name"
                    className="text-xs font-semibold text-[#27272A] block"
                  >
                    Creator or Studio Name
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g., Your Animation Lab"
                      className="w-full bg-[#FAF9F6] border border-[#DDD9D0] rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#141416] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216]"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="text-xs font-semibold text-[#27272A] block">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.com"
                    className="w-full bg-[#FAF9F6] border border-[#DDD9D0] rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#141416] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216]"
                  />
                </div>
              </div>

              {authMode !== 'reset' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="text-xs font-semibold text-[#27272A] block"
                    >
                      Password
                    </label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('reset');
                          setAuthError(null);
                          setAuthNotice(null);
                        }}
                        className="text-[11px] font-medium text-[#B85607] hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full bg-[#FAF9F6] border border-[#DDD9D0] rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#141416] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:border-[#F58216]"
                    />
                  </div>
                </div>
              )}

              <button
                id="auth-submit-btn"
                type="submit"
                disabled={authBusy}
                className="w-full py-3 px-4 rounded-xl bg-[#141416] hover:bg-[#2A2A2E] disabled:opacity-50 text-[#FAF9F6] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                {authBusy
                  ? 'Please wait...'
                  : authMode === 'login'
                    ? 'Sign In to Studio'
                    : authMode === 'signup'
                      ? 'Create Studio Account'
                      : 'Send Password Reset Email'}
                {!authBusy && <ArrowRight className="w-4 h-4 text-[#F58216]" />}
              </button>

              {authMode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                    setAuthNotice(null);
                  }}
                  className="w-full py-2 text-xs font-medium text-[#54534E] hover:text-[#141416]"
                >
                  Back to Sign In
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
