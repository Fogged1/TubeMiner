import type {
  BudgetTier,
  CameraMotion,
  CharacterArtStyle,
  ContentFormat,
  GeminiVoiceName,
  HookStrategy,
  MediaDirectionMode,
  MusicMood,
  ProductionMode,
  ProjectConfig,
  SceneTransition,
  SfxCue,
  ShotFunction,
  StageMotionStyle,
  StoryScene,
  StoryStructure,
  StyleDefinition,
  StyleId,
  VfxOverlayStyle,
} from './types.ts';
import { getVectorArtKitById } from './vectorLibrary.ts';

export const CHARACTER_TURNAROUND_FRAMING =
  'character turnaround sheet, front and side view, neutral studio background';

export interface CharacterArtStylePreset {
  id: CharacterArtStyle;
  label: string;
  badge: string;
  dimension: '3D' | '2.5D' | '2D';
  description: string;
  visualTreatment: string;
  aiReferenceText: string;
  avoid: string;
  bestFor: string;
  promptSnippet: string;
  transferableDesignTraits?: string;
  animationMotionCue: string;
  previewCardImage: string;
  previewMiniImage: string;
}

export const CHARACTER_ART_STYLES: CharacterArtStylePreset[] = [
  {
    id: 'cartoon-3d-pixar',
    label: '3D Stylized Feature',
    badge: '3D Feature',
    dimension: '3D',
    description:
      'Sculpted, appealing animated-feature characters with simplified anatomy, carefully designed facial planes, expressive eyes, and believable material response.',
    visualTreatment:
      'Use coherent 3D forms, subtle skin response, tactile fabric, shaped hair masses, soft contact shadows, and gentle rim light. Keep eyes expressive without making them glassy or oversized by default. Environments and props should use the same stylized level of realism.',
    aiReferenceText:
      'Render the character and scene as polished stylized 3D animation with sculpted forms, expressive facial design, restrained skin and fabric detail, soft physically motivated lighting, and coherent materials. Preserve the character\'s established identity and proportions.',
    avoid:
      'Photoreal faces attached to cartoon bodies, plastic skin, excessive pores, mismatched realistic backgrounds, 2D ink outlines or pencil sketches.',
    bestFor: 'Storytelling, comedy skits, relatable everyday situations, and surreal shorts',
    promptSnippet:
      '3D stylized animated feature character and scene, sculpted forms, expressive facial design, restrained tactile skin and fabric detail, soft physically motivated studio rim lighting, coherent 3D materials',
    animationMotionCue:
      'Smooth appealing 3D character acting with clear weight, subtle eye blinks, secondary cloth/hair motion, and stable surface shaders.',
    previewCardImage: '/assets/presets/cards/characters/3d-stylized-feature.webp',
    previewMiniImage: '/assets/presets/mini/characters/3d-stylized-feature.webp',
  },
  {
    id: 'claymation-3d',
    label: '3D Claymation / Stop-Motion',
    badge: '3D Clay',
    dimension: '3D',
    description:
      'A handmade miniature appearance built from clay-like forms, simplified joints, and tactile sculpting that feels physically assembled and handled.',
    visualTreatment:
      'Use visible fingerprints or tool marks sparingly, matte clay surfaces, chunky silhouettes, and miniature-set lighting. Hair and clothing should read as sculpted material. For animation, use deliberate pose-to-pose timing and controlled holds while maintaining stable identity.',
    aiReferenceText:
      'Create a handmade clay stop-motion appearance with sculpted clay forms, subtle fingerprint texture, charming simplified anatomy, tactile props, soft miniature-set shadows, and consistent physical materials across the environment.',
    avoid:
      'Photoreal skin, flowing strand hair, cloth simulation that contradicts sculpted clay, random texture flicker between shots, 2D lineart.',
    bestFor: 'Cozy stories, absurd humor, moral tales, and approachable explainers',
    promptSnippet:
      '3D handmade clay stop-motion character and miniature scene, sculpted matte polymer clay forms, subtle fingerprint texture, charming simplified anatomy, tactile props, warm miniature-set shadows',
    animationMotionCue:
      'Deliberate stop-motion pose-to-pose timing with subtle handcrafted holds, tactile physical weight, and stable clay texture placement.',
    previewCardImage: '/assets/presets/cards/characters/3d-claymation-stop-motion.webp',
    previewMiniImage: '/assets/presets/mini/characters/3d-claymation-stop-motion.webp',
  },
  {
    id: 'toy-lowpoly-3d',
    label: '3D Stylized Low-Poly / Toy',
    badge: '3D Toy',
    dimension: '3D',
    description:
      'A simplified designer-toy look using chunky geometric forms, economical facial features, and bold color blocks that stay readable at thumbnail size.',
    visualTreatment:
      'Use broad faceted planes or softly finished geometric masses, short simple digits where appropriate, minimal surface noise, and matte or softly glossy vinyl-like materials. Preserve clean separation between limbs and props. Avoid mixing unrelated facet sizes.',
    aiReferenceText:
      'Render a stylized geometric toy character with chunky proportions, simplified facial features, bold coordinated color blocks, broad low-poly forms, and restrained vinyl-like material response. Build the surrounding props and scenery with the same geometric simplicity.',
    avoid:
      'Detailed pores, dense fabric weave, accidental jagged geometry, arbitrary faceting, excessively reflective plastic, 2D ink outlines.',
    bestFor: 'Technology, gaming, cryptocurrency or finance explainers, and fast-paced list content',
    promptSnippet:
      '3D stylized geometric vinyl designer toy character and scene, chunky proportions, simplified facial features, bold coordinated color blocks, broad low-poly forms, restrained matte-vinyl finish',
    transferableDesignTraits: 'chunky geometric toy proportions, economical facial features, and bold color blocks',
    animationMotionCue:
      'Snappy articulated toy-like poses with clean geometric silhouettes and crisp readable beats.',
    previewCardImage: '/assets/presets/cards/characters/3d-stylized-low-poly-toy.webp',
    previewMiniImage: '/assets/presets/mini/characters/3d-stylized-low-poly-toy.webp',
  },
  {
    id: 'cartoon-2.5d',
    label: '2.5D Cel-Shaded Hybrid',
    badge: '2.5D Hybrid',
    dimension: '2.5D',
    description:
      'A dimensional rendering treatment combining 3D volume with crisp dark outlines, stepped comic shadow shapes, and a controlled graphic finish.',
    visualTreatment:
      'Use crisp selective outlines, two or three main shading bands, simplified materials, and purposeful graphic highlights. Keep line weight and light direction consistent. Backgrounds may use layered depth, but their edge and shading treatment should belong to the same world.',
    aiReferenceText:
      'Render the character and scene with dimensional forms, crisp ink-like outlines, stepped cel-shading, controlled comic shadow shapes, and graphic highlights. Preserve clear silhouette separation and a consistent outline system across people, props, and scenery.',
    avoid:
      'Photoreal gradients mixed with flat faces, noisy outlines, uncontrolled edge flicker, gloss that overwhelms the cel shading.',
    bestFor: 'Action shorts, science fiction, superhero stories, and gaming lore',
    promptSnippet:
      '2.5D cel-shaded hybrid character and scene, dimensional 3D forms with crisp graphic ink outlines, stepped cel-shading, controlled comic shadow shapes, dynamic rim highlights',
    animationMotionCue:
      'Crisp dynamic comic-action posing with consistent outline weight and snappy impact holds.',
    previewCardImage: '/assets/presets/cards/characters/2-5d-cel-shaded-hybrid.webp',
    previewMiniImage: '/assets/presets/mini/characters/2-5d-cel-shaded-hybrid.webp',
  },
  {
    id: 'cartoon-2d-flat',
    label: '2D Clean Vector / Flat',
    badge: '2D Vector',
    dimension: '2D',
    description:
      'A precise flat illustration style built from clean geometric shapes, limited colors, and simple expressive features that communicate through silhouette and pose.',
    visualTreatment:
      'Use smooth closed shapes, flat fills, either no outlines or consistent thin strokes, and very limited shading. Keep details sparse and spacing intentional. Use matching geometric construction for scenery and props.',
    aiReferenceText:
      'Create a clean flat vector-style scene with simplified geometric characters, smooth solid color fills, restrained uniform outlines, clear gestures, and an uncluttered composition. Use the same flat visual construction throughout.',
    avoid:
      'Photographic textures, painterly marks, 3D skin, elaborate gradients, inconsistent outline weights.',
    bestFor: 'Education, productivity, finance, psychology, and factual explainers',
    promptSnippet:
      '2D clean flat vector illustration, simplified geometric characters, smooth solid color fills, restrained uniform outlines, clear gestures, uncluttered modern composition',
    animationMotionCue:
      'Clean motion-graphics easing, snappy geometric gestures, and crisp silhouette transitions.',
    previewCardImage: '/assets/presets/cards/characters/2d-clean-vector-flat.webp',
    previewMiniImage: '/assets/presets/mini/characters/2d-clean-vector-flat.webp',
  },
  {
    id: 'storybook-2d',
    label: '2D Hand-Drawn Storybook',
    badge: '2D Storybook',
    dimension: '2D',
    description:
      'A warm illustrative treatment using organic ink lines, watercolor or gouache-like color, soft readable proportions, and an expressive handmade quality.',
    visualTreatment:
      'Use lightly irregular contours, transparent or opaque pigment washes, visible paper grain, and selective small details. Keep faces and hands readable despite the loose finish. Backgrounds should support the story through texture and atmosphere.',
    aiReferenceText:
      'Illustrate the character and environment as a hand-drawn storybook image with organic ink lines, watercolor or gouache washes, warm paper texture, gentle shapes, and emotionally readable expressions.',
    avoid:
      'Perfect vector precision, photographic faces, excessive paper grain over facial features, muddy color washes, 3D CGI shaders.',
    bestFor: 'Bedtime stories, wholesome narratives, emotional stories, and short reflections',
    promptSnippet:
      '2D hand-drawn storybook illustration, organic ink lines, soft watercolor and gouache washes, warm paper grain texture, gentle expressive proportions',
    animationMotionCue:
      'Gentle storybook pacing with soft natural gestures and stable paper/pigment texture.',
    previewCardImage: '/assets/presets/cards/characters/2d-hand-drawn-storybook.webp',
    previewMiniImage: '/assets/presets/mini/characters/2d-hand-drawn-storybook.webp',
  },
  {
    id: 'gothic-2d',
    label: '2D Dark Gothic / Burton-esque',
    badge: '2D Gothic',
    dimension: '2D',
    description:
      'An original gothic storybook design language using elongated proportions, angular silhouettes, oversized expressive eyes, sketchy ink, and eerie charm.',
    visualTreatment:
      'Use lanky limbs, restrained asymmetry, expressive dark eyes, sketchy crosshatching, and desaturated charcoal, dusty teal, gray, or muted violet. Keep the mood controlled and avoid making every face identical. Architectural shapes may echo the character\'s elongated rhythm.',
    aiReferenceText:
      'Create an original dark gothic cartoon character with elongated proportions, an angular silhouette, oversized expressive eyes, restrained asymmetry, sketchy ink texture, and a desaturated moody palette. Match the environment\'s visual treatment and preserve readable emotion.',
    avoid:
      'Copied recognizable characters, compulsory skulls or gore, excessive black that hides acting, generic photoreal horror.',
    bestFor: 'Scary stories, supernatural mysteries, eerie drama, and suspense',
    promptSnippet:
      '2D original dark gothic cartoon illustration, elongated lanky proportions, angular silhouette, oversized expressive eyes, sketchy ink crosshatching, desaturated moody charcoal and dusty teal palette',
    transferableDesignTraits:
      'elongated gothic proportions, angular narrow silhouette, oversized expressive eyes, dark costume cues, and a quietly eerie personality',
    animationMotionCue:
      'Deliberate theatrical angular gestures, haunting still pauses, and expressive eye acting.',
    previewCardImage: '/assets/presets/cards/characters/2d-dark-gothic-burton-esque.webp',
    previewMiniImage: '/assets/presets/mini/characters/2d-dark-gothic-burton-esque.webp',
  },
  {
    id: 'retro-90s-2d',
    label: '2D Retro 90s Cartoon',
    badge: '2D 90s Retro',
    dimension: '2D',
    description:
      'An energetic television-cartoon treatment with thick tapered outlines, elastic posing, punchy color blocks, and immediately readable visual comedy.',
    visualTreatment:
      'Use thick tapered outlines, exaggerated squash-and-stretch shapes, punchy color blocks, and small amounts of print or halftone texture. Simplify hands and clothing details. Stage reactions against backgrounds that do not compete with the face.',
    aiReferenceText:
      'Render an original retro 1990s-style cartoon scene with thick tapered ink outlines, exaggerated expressive posing, bold color blocks, energetic facial acting, and restrained halftone texture. Maintain consistent character shapes across shots.',
    avoid:
      'Copied franchise characters, random changes in anatomy, overly detailed shading, excessive texture over outlines, 3D CGI shaders.',
    bestFor: 'Nostalgic comedy, pop-culture commentary, reactions, and absurd stories',
    promptSnippet:
      '2D original retro 1990s television cartoon, thick tapered ink outlines, exaggerated expressive squash-and-stretch posing, bold color blocks, subtle halftone print texture',
    transferableDesignTraits:
      'bold elastic cartoon shapes, exaggerated comic facial acting, and punchy color blocking',
    animationMotionCue:
      'Elastic squash-and-stretch cartoon timing, snappy smears/holds, and big expressive reaction beats.',
    previewCardImage: '/assets/presets/cards/characters/2d-retro-90s-cartoon.webp',
    previewMiniImage: '/assets/presets/mini/characters/2d-retro-90s-cartoon.webp',
  },
  {
    id: 'anime-webtoon-2d',
    label: '2D Modern Anime / Webtoon',
    badge: '2D Anime',
    dimension: '2D',
    description:
      'A contemporary drawn treatment with clean digital lines, expressive eye design, carefully shaped hair masses, and controlled cinematic cel-shading.',
    visualTreatment:
      'Use precise facial landmarks, designed hair clumps, expressive brows, and clean shadow shapes. Reserve glow and detailed highlights for motivated focal moments. Environments should share the scene\'s palette, lighting, and level of finish.',
    aiReferenceText:
      'Render the character and scene as modern anime or webtoon illustration with clean digital linework, consistent facial construction, detailed expressive eyes, shaped hair masses, controlled cel-shading, and purposeful cinematic accents.',
    avoid:
      'Random oversized eyes on every age group, copied recognizable characters, inconsistent face shapes, unmotivated bloom.',
    bestFor: 'Motivation, dramatic twists, romance, fantasy lore, and anime-influenced stories',
    promptSnippet:
      '2D modern anime webtoon illustration, crisp digital linework, consistent facial landmarks, detailed expressive eyes, shaped hair masses, controlled cel-shading with motivated rim highlights',
    transferableDesignTraits:
      'sharp stylized anime facial construction, shaped hair clumps, and dramatic expressive eyes',
    animationMotionCue:
      'Dramatic anime keyframe pacing with wind-touched hair/clothing, sharp glances, and motivated lighting accents.',
    previewCardImage: '/assets/presets/cards/characters/2d-modern-anime-webtoon.webp',
    previewMiniImage: '/assets/presets/mini/characters/2d-modern-anime-webtoon.webp',
  },
  {
    id: 'semireal-3d',
    label: '3D Stylized Semi-Realistic',
    badge: '3D Cinema',
    dimension: '3D',
    description:
      'A cinematic 3D treatment grounded in believable human anatomy and physical materials, with subtle stylization of facial features, eyes, or hair.',
    visualTreatment:
      'Use realistic body mechanics, restrained skin texture, coherent fabric scale, shaped but plausible hair, and motivated cinematic lighting. Maintain facial identity across angles. Match environmental material realism to the character.',
    aiReferenceText:
      'Render the character and scene in cinematic semi-realistic 3D with believable anatomy, subtly stylized facial design, restrained skin and fabric detail, coherent physically based materials, and motivated light. Keep expressions natural and readable.',
    avoid:
      'Uncanny glassy eyes, extreme caricature, over-sharpened pores, photoreal scenery paired with visibly toy-like anatomy, 2D ink outlines.',
    bestFor: 'Dark history, thrillers, biographies, dramatic narration, and cinematic shorts',
    promptSnippet:
      '3D cinematic semi-realistic character and scene, believable anatomy with subtle stylized facial design, restrained skin and fabric PBR shaders, motivated dramatic lighting',
    animationMotionCue:
      'Grounded cinematic naturalism with subtle micro-expressions, realistic weight, and smooth camera choreography.',
    previewCardImage: '/assets/presets/cards/characters/3d-stylized-semi-realistic.webp',
    previewMiniImage: '/assets/presets/mini/characters/3d-stylized-semi-realistic.webp',
  },
  {
    id: 'classic-stickman',
    label: 'Classic Stickman',
    badge: '2D Ink',
    dimension: '2D',
    description:
      'An extremely economical figure language using a simple outlined head, line-based torso and limbs, sparse facial marks, and iconic accent props.',
    visualTreatment:
      'Use clean black ink lines, a light background, sparse facial features, and selective accent colors. Keep limb connections readable. Simplify clothing into a few marks or color areas rather than fully rendered garments. Reduce environments to essential cues.',
    aiReferenceText:
      'Draw an expressive classic stick figure with a simple outlined head, line-based body and limbs, minimal facial marks, clear gesture, and a few iconic story props. Use sparse matching environmental linework and generous negative space.',
    avoid:
      'Detailed skin or clothing, complex realistic scenery, thick body masses that erase the stick-figure construction, ambiguous limb connections.',
    bestFor: 'Quick explainers, whiteboard-style comedy, debates, and simple storytelling',
    promptSnippet:
      '2D expressive classic stick figure editorial illustration, simple outlined head, clean line-based body and limbs, minimal facial marks, iconic accent props, generous negative space',
    transferableDesignTraits:
      'minimal stick-figure head and line-limb silhouette with iconic accent props',
    animationMotionCue:
      'Snappy expressive line gestures, quick head tilts, and punchy minimal timing.',
    previewCardImage: '/assets/presets/cards/characters/classic-stickman.webp',
    previewMiniImage: '/assets/presets/mini/characters/classic-stickman.webp',
  },
  {
    id: 'commuter-stickman',
    label: 'Commuter Slate Stickman',
    badge: '2D Cel Stick',
    dimension: '2D',
    description:
      'Deadpan white pill-body stickman with oversized round head, thin black stick limbs, and a minimal accent tie/prop inside a cool slate-teal cel-shaded 2D modern world.',
    visualTreatment:
      'Pair a crisp bold-outlined white pill-torso stickman (oversized round white head, subtle dot eyes, deadpan flat mouth, thin black stick arms/legs, small black oval hands/feet, minimal colored tie or accessory) with a cool desaturated slate-teal and blue-grey hand-drawn 2D animated background (subway, office, apartment, city transit) with clean ink linework and soft cel shading.',
    aiReferenceText:
      'Draw a clean bold-outlined white pill-body stickman character with an oversized round white head, subtle deadpan dot eyes, thin black stick arms and legs, small black oval mittens and feet, and a single muted accent item (such as a teal necktie), placed inside a cool slate-teal hand-drawn 2D cel-shaded modern interior or urban background with crisp ink outlines.',
    avoid:
      'Realistic human faces, fleshy skin tones, 3D plastic rendering, messy sketchy scribbles, overly bright neon backgrounds.',
    bestFor: 'Modern life comedy, relatable office/commuter shorts, psychology explainers, and deadpan commentary',
    promptSnippet:
      '2D viral YouTube animated commuter stickman style, crisp bold black-outlined white pill-torso stickman with oversized round white head, deadpan dot eyes, thin black stick limbs, minimal muted accent accessory, inside a cool slate-teal hand-drawn 2D cel-shaded modern background with clean ink outlines',
    transferableDesignTraits:
      'oversized round white stickman head, pill-shaped white torso, deadpan expression, thin black stick limbs, cool slate-teal modern cel-shaded world',
    animationMotionCue:
      'Deadpan dry-comedy timing, crisp step-cycles, subtle eye blinks, and clean parallax camera slides through modern interiors.',
    previewCardImage: '/assets/presets/cards/characters/commuter-stickman.webp',
    previewMiniImage: '/assets/presets/mini/characters/commuter-stickman.webp',
  },
  {
    id: 'caveman-comic-stickman',
    label: 'Earthy Comic Stickman',
    badge: '2D Ink Comic',
    dimension: '2D',
    description:
      'High-energy white round-head stickman with bold comic brows, expressive grins, hand-drawn patterned costume, and chunky inked props in a warm ochre sandstone comic world.',
    visualTreatment:
      'Draw an expressive bold-outlined white round-head stickman with thick angled eyebrows, energetic comic mouth expressions, optional spiky hair tuft, thin black stick limbs, and textured hand-drawn outfits (such as spotted tunics or rustic gear) wielding chunky inked props inside a warm earthy ochre/tan hand-drawn 2D comic book environment with textured rocky ink contours and warm cel shading.',
    aiReferenceText:
      'Create an energetic 2D comic stickman character with a bold black-outlined white round head, expressive thick eyebrows and grin, thin black stick arms and legs, wearing a hand-drawn patterned costume and holding chunky inked story props, set inside a warm ochre and sandstone hand-drawn 2D comic background with textured ink outlines and subtle cel shading.',
    avoid:
      'Sterile white void backgrounds, stiff lifeless poses, 3D CGI gloss, realistic human skin or detailed anatomical muscles.',
    bestFor: 'Prehistoric comedy, survival stories, invention history, slapstick action, and energetic storytelling',
    promptSnippet:
      '2D viral YouTube earthy comic stickman illustration, bold black-outlined white round-head stickman with energetic comic brows and grin, thin black stick limbs, hand-drawn patterned costume and chunky inked props, set in a warm ochre sandstone 2D comic background with textured rocky ink lines and soft cel shading',
    transferableDesignTraits:
      'expressive comic-brow white stickman head, textured hand-drawn costume, chunky inked props, warm ochre-tan hand-drawn comic world',
    animationMotionCue:
      'Punchy slapstick action swings, exaggerated brow reactions, smear motion arcs, and snappy comic impact beats.',
    previewCardImage: '/assets/presets/cards/characters/caveman-comic-stickman.webp',
    previewMiniImage: '/assets/presets/mini/characters/caveman-comic-stickman.webp',
  },
  {
    id: 'painted-world-stickman',
    label: 'Painted-World Stickman',
    badge: '2D Storybook Stick',
    dimension: '2D',
    description:
      'Crisp inked white round-head stickman dressed in period historical attire, contrasting sharply against a lush watercolor-gouache painted storybook landscape.',
    visualTreatment:
      'Combine a clean bold-outlined white round-head stickman (expressive cartoon eyes, thin black stick arms and legs, wearing detailed period-accurate tunics, cloaks, or historical costumes with simple sandals/props) against a richly painted 2D watercolor and gouache illustrated world (cobblestone roads, vineyards, ancient cities, castles, sunlit skies) so the minimalist stickman hero pops effortlessly off a cinematic painted backdrop.',
    aiReferenceText:
      'Illustrate a crisp bold-outlined white round-head stickman character with expressive cartoon eyes and thin black stick limbs, dressed in period historical clothing (such as a tunic, cloak, and sandals), standing inside a richly painted 2D watercolor and gouache storybook landscape with cobblestone paths, lush foliage, and sunlit architecture.',
    avoid:
      'Turning the stickman into a realistic human, flattening the painted environment into plain flat vectors, neon sci-fi colors, 3D plastic shaders.',
    bestFor: 'Ancient history explainers, mythology, biographies, educational storytelling, and viral documentary shorts',
    promptSnippet:
      '2D viral YouTube historical storybook stickman style, crisp bold black-outlined white round-head stickman with expressive cartoon eyes and thin black stick limbs wearing period historical attire, contrasted against a richly painted watercolor-gouache 2D storybook landscape with sunlit depth and ink detail',
    transferableDesignTraits:
      'clean inked white stickman hero in period historical costume contrasted against a lush watercolor-gouache painted storybook world',
    animationMotionCue:
      'Smooth documentary pans across painted storybook landscapes with clean walking stickman silhouettes and expressive eye/hand acting.',
    previewCardImage: '/assets/presets/cards/characters/painted-world-stickman.webp',
    previewMiniImage: '/assets/presets/mini/characters/painted-world-stickman.webp',
  },
  {
    id: 'outlined-chibi',
    label: 'Outlined Cartoon Chibi',
    badge: '2D Chibi',
    dimension: '2D',
    description:
      'A cute stylized figure treatment using a deliberately oversized head, compact body, simplified limbs, thick clean outlines, and energetic personality.',
    visualTreatment:
      'Use thick clean outlines, small hands and feet, bold expressions, and simple cel-shaded color areas. Maintain the chosen head-to-body ratio across shots. Ensure props remain usable and visible despite the compact anatomy.',
    aiReferenceText:
      'Create an outlined cartoon chibi character with an oversized expressive head, compact body, simplified limbs, thick clean ink contours, lively gesture, and bold readable color areas. Use compatible simplified surroundings and consistent proportions.',
    avoid:
      'Changing apparent age without instruction, intricate anatomy, photographic skin, exaggerated proportions that make the action impossible to read.',
    bestFor: 'Cute comedy, reaction skits, fast-paced meme stories, and lighthearted shorts',
    promptSnippet:
      '2D outlined cartoon chibi character and scene, oversized expressive head, compact body, simplified limbs, thick clean ink contours, lively gesture, bold flat cel-shaded colors',
    transferableDesignTraits:
      'oversized expressive chibi head, compact body, simplified limbs, and lively comic gestures',
    animationMotionCue:
      'Bouncy snappy chibi motion with quick expressive pops and readable compact gestures.',
    previewCardImage: '/assets/presets/cards/characters/outlined-cartoon-chibi.webp',
    previewMiniImage: '/assets/presets/mini/characters/outlined-cartoon-chibi.webp',
  },
  {
    id: 'paper-cutout',
    label: 'Layered Paper Cutout',
    badge: '2.5D Craft',
    dimension: '2.5D',
    description:
      'A tactile craft treatment made from visible stacked matte colored paper shapes with cut edges, fiber grain, and coherent shallow cast shadows.',
    visualTreatment:
      'Use matte colored paper, subtle fiber grain, clean or gently imperfect cut edges, and consistent shallow layer spacing. Keep offset shadows coherent with one light source. Use broad shapes and limited detail; facial features may be drawn or cut from small paper pieces.',
    aiReferenceText:
      'Construct the character and scene as layered colored-paper cutouts with tactile matte surfaces, visible cut edges, subtle paper grain, shallow stacked depth, and coherent soft offset shadows. Preserve expressive silhouettes and a restrained editorial palette.',
    avoid:
      'Glossy plastic, deep sculpted 3D anatomy, random drop-shadow directions, excessive tiny layers, photographic fabric textures.',
    bestFor: 'Editorial essays, quirky history, reflective stories, and tactile craft narratives',
    promptSnippet:
      '2.5D layered colored-paper cutout craft scene, tactile matte paper with subtle fiber grain, visible cut edges, shallow stacked depth, coherent soft offset drop shadows',
    animationMotionCue:
      'Craft-table stop-motion layering with crisp cutout pivots, hinged limbs, and consistent offset shadow direction.',
    previewCardImage: '/assets/presets/cards/characters/layered-paper-cutout.webp',
    previewMiniImage: '/assets/presets/mini/characters/layered-paper-cutout.webp',
  },
  {
    id: 'block-avatar',
    label: 'Block Avatar · Roblox-Inspired',
    badge: '3D Block',
    dimension: '3D',
    description:
      'An original friendly game avatar constructed from a broad rectangular torso, chunky cuboid limbs, and a simple head with economical facial marks. Identity comes from silhouette, hair shapes, outfit colors, and accessories rather than realistic anatomy.',
    visualTreatment:
      'Use clean matte or mildly plastic-like surfaces, large stable body segments, simple hands, and clear separation between the limbs and carried objects. Keep limb construction consistent in every view.',
    aiReferenceText:
      'Create an original chunky block-avatar character with a rectangular torso, cuboid arms and legs, simplified friendly facial marks, geometric hair, clean game-like materials, and a stable recognizable outfit. Adapt props and environment to the same modular construction.',
    avoid:
      'Realistic finger anatomy, detailed skin, smooth fully human body proportions, copied specific avatars, changing limb proportions, copied game UI or logos.',
    bestFor: 'Block World stories, playful comedy, gaming explainers & approachable adventure',
    promptSnippet:
      '3D chunky modular block-avatar character (Roblox-inspired), broad rectangular torso, cuboid arms and legs, simplified printed friendly face, geometric hair, clean matte plastic game materials, consistent modular block construction',
    transferableDesignTraits:
      'chunky cuboid avatar proportions, broad rectangular torso, geometric hair, and clean color-blocked outfit',
    animationMotionCue:
      'Playful articulated block-avatar movement with crisp cuboid limb swings, expressive printed face swaps, and stable modular topology.',
    previewCardImage: '/assets/presets/cards/characters/block-avatar-roblox-inspired.webp',
    previewMiniImage: '/assets/presets/mini/characters/block-avatar-roblox-inspired.webp',
  },
  {
    id: 'urban-crime-comic',
    label: 'Urban Crime Comic · GTA-Inspired',
    badge: '2D Editorial',
    dimension: '2D',
    description:
      'A graphic illustrated character with believable anatomy, confident posture, a clearly designed face, and dramatic ink-defined planes inspired by illustrated crime-game loading-screen art.',
    visualTreatment:
      'Use bold outer contours, selective interior details, flat saturated colors, decisive shadow shapes, and an original costume. Maintain facial landmarks across angles, including brows, nose shape, jaw, and hair silhouette.',
    aiReferenceText:
      'Illustrate an original urban graphic-comic character with believable anatomy, expressive posture, confident black contour lines, flat rich colors, and hard-edged cinematic shadows. Preserve the supplied face and clothing identity across shots.',
    avoid:
      'Photoreal skin, photorealistic gameplay rendering, copied game protagonists, unnecessary weapons, uniform angry expressions, detailed airbrushed shading.',
    bestFor: 'Urban Crime Comic, satirical city stories, dramatic narration & original noir/crime fiction',
    promptSnippet:
      '2D urban editorial graphic-comic illustration (loading-screen art style), believable adult anatomy, bold confident black contour lines, flat rich saturated colors, hard-edged cinematic graphic shadow masses',
    transferableDesignTraits:
      'believable confident adult silhouette, sharp urban styling, expressive posture, and bold graphic shadow planes',
    animationMotionCue:
      'Confident cinematic comic-panel staging with sharp pose transitions, strong silhouette reads, and crisp hard-shadow stability.',
    previewCardImage: '/assets/presets/cards/characters/urban-crime-comic-character.webp',
    previewMiniImage: '/assets/presets/mini/characters/urban-crime-comic-character.webp',
  },
  {
    id: 'voxel-character',
    label: 'Voxel Character',
    badge: '3D Voxel',
    dimension: '3D',
    description:
      'A volumetric character built from many visibly small cubes, with stepped facial and body contours. Each body part consists of multiple voxel units rather than one large smooth rectangular segment.',
    visualTreatment:
      'Use coherent cube size, simplified cubic features, stepped hair masses, readable clothing color regions, and carefully constructed hands or block gestures. Preserve enough resolution for the chosen action while maintaining visible voxel construction.',
    aiReferenceText:
      'Construct the character entirely from small three-dimensional cubic voxels with consistent voxel scale, stepped silhouette, block-cluster hair and clothing, expressive simplified features, and coherent lighting. Keep carried props similarly voxel-built.',
    avoid:
      'Smooth skin, broad unsegmented block-avatar limbs, random voxel density, ambiguous limbs, accidental melted geometry, noisy cubic detail that hides emotion.',
    bestFor: 'Voxel Adventure, game-like stories, survival challenges & geometric explainers',
    promptSnippet:
      '3D volumetric voxel character constructed entirely from small coherent cubic voxels, stepped silhouette, block-cluster hair and clothing, simplified cubic facial features, warm directional voxel lighting',
    transferableDesignTraits:
      'small-cube stepped voxel silhouette, coherent voxel scale, and crisp cubic color blocking',
    animationMotionCue:
      'Crisp geometric voxel animation preserving constant cube scale, clean stepped contours, and coherent directional cube shading.',
    previewCardImage: '/assets/presets/cards/characters/voxel-character.webp',
    previewMiniImage: '/assets/presets/mini/characters/voxel-character.webp',
  },
  {
    id: 'neon-cel-shaded-hero',
    label: 'Neon Cel-Shaded Hero',
    badge: '2.5D Cel',
    dimension: '2.5D',
    description:
      'An angular contemporary character design with expressive facial features, clear hair masses, and dimensional forms simplified into graphic cel-shading with selective colored rim light.',
    visualTreatment:
      'Use clean outlines or controlled edge definition, two or three deliberate shading bands, precise facial landmarks, and narrow cyan or magenta light accents. Avoid changing the character identity into a generic armored hero.',
    aiReferenceText:
      'Render the character with clean angular forms, expressive facial design, crisp dimensional cel-shading, controlled outline treatment, and selective cyan or magenta rim light. Preserve the established clothing, age, and proportions, and match the environment lighting.',
    avoid:
      'Glow on every contour, featureless dark faces, mandatory futuristic armor, copied heroes, uncontrolled gradients replacing cel shadows.',
    bestFor: 'Neon Cyberpunk, futuristic adventures, sci-fi commentary & energetic action explainers',
    promptSnippet:
      '2.5D angular cel-shaded hero character, expressive facial landmarks, crisp 2-3 band dimensional cel-shading, clean controlled ink edge definition, selective cyan and magenta rim lighting',
    transferableDesignTraits:
      'clean angular silhouette, distinct layered hair masses, sharp expressive eyes, and graphic cel-shaded form',
    animationMotionCue:
      'Dynamic modern cel-shaded acting with crisp rim-light highlights, sharp silhouette reads, and energetic pose transitions.',
    previewCardImage: '/assets/presets/cards/characters/neon-cel-shaded-hero.webp',
    previewMiniImage: '/assets/presets/mini/characters/neon-cel-shaded-hero.webp',
  },
  {
    id: 'halftone-comic',
    label: 'Halftone Comic Character',
    badge: '2D Pop Print',
    dimension: '2D',
    description:
      'An expressive original comic figure defined by strong ink contours, purposeful exaggeration, graphic shadows, and visible print-screen halftone dot texture.',
    visualTreatment:
      'Use readable brows and mouth shapes, strong hand gestures, process-color fills, selective halftone dots, and clean facial focal areas. Keep dot size suitable for the delivery resolution and avoid texture flicker in animation.',
    aiReferenceText:
      'Draw an expressive original pop-comic character with confident black ink contours, bold controlled color blocks, hard shadow shapes, selective visible halftone texture, and a clear action pose. Preserve face construction and costume continuity.',
    avoid:
      'Copied franchise characters, dense dots across the eyes, random speech balloons, gradients that obscure flat ink design, unstable print texture.',
    bestFor: 'Comic Halftone Pop, punchy comedy, reactions, pop-culture essays & energetic Shorts',
    promptSnippet:
      '2D vivid pop-comic printed illustration, confident bold black ink contours, flat CMYK process-color blocks, hard graphic shadows, controlled visible halftone dot screen texture, expressive comic acting',
    transferableDesignTraits:
      'bold inked facial expressions, dynamic hand gestures, graphic shadow shapes, and crisp pop-comic energy',
    animationMotionCue:
      'Snappy comic-book action beats with crisp inked silhouettes, dramatic gesture pops, and locked non-flickering halftone screens.',
    previewCardImage: '/assets/presets/cards/characters/halftone-comic-character.webp',
    previewMiniImage: '/assets/presets/mini/characters/halftone-comic-character.webp',
  },
  {
    id: 'miniature-diorama',
    label: 'Miniature Diorama Character',
    badge: '3D Diorama',
    dimension: '3D',
    description:
      'A small sculpted figurine with readable stylized anatomy, a modestly enlarged head, simplified facial features, and tactile matte materials resembling a crafted physical miniature.',
    visualTreatment:
      'Use clean broad forms, simplified hair and fabric folds, soft contact shadows, and restrained surface detail. Keep proportions more natural than extreme chibi. A display base is optional and should not follow the character into every scene.',
    aiReferenceText:
      'Create a carefully sculpted miniature character with friendly readable features, a moderately enlarged head, simplified body forms, tactile matte materials, and soft coherent lighting. Preserve the supplied age, facial identity, outfit, and believable interaction with miniature props.',
    avoid:
      'Automatically making every subject a child, extreme chibi anatomy, shiny vinyl everywhere, compulsory display plinths, oversized props that break scale.',
    bestFor: 'Isometric Miniature World, cozy stories, city simulations & editorial dioramas',
    promptSnippet:
      '3D sculpted miniature diorama figurine character, moderately enlarged head with friendly readable features, simplified matte tactile materials, clean fabric folds, soft miniature contact shadows, no display plinth',
    transferableDesignTraits:
      'crafted miniature figurine proportions, moderately enlarged friendly head, simplified tactile forms, and warm diorama presence',
    animationMotionCue:
      'Charming miniature diorama staging with smooth tabletop weight, soft grounded contact shadows, and consistent miniature scale.',
    previewCardImage: '/assets/presets/cards/characters/miniature-diorama-character.webp',
    previewMiniImage: '/assets/presets/mini/characters/miniature-diorama-character.webp',
  },
];

export function getCharacterArtStyleById(id?: CharacterArtStyle): CharacterArtStylePreset {
  return CHARACTER_ART_STYLES.find((s) => s.id === id) ?? CHARACTER_ART_STYLES[0];
}

export const STYLE_CATALOG: StyleDefinition[] = [
  // MODE B: CODE ENGINE (Scalable daily YouTube / Shorts local render)
  {
    id: 'B1',
    code: 'B1',
    name: 'Minimal Line Art',
    mode: 'mode-b',
    bestFor: '5–10 min explainers, psychology, productivity & dry editorial humor',
    description:
      'An economical drawing style built from expressive black contours, open negative space, and a few essential props where silhouette, gesture, and placement communicate the story.',
    visualTreatment:
      'Use sparse, confident ink contours of consistent weight on a clean background. Simplify faces and objects into immediately recognizable shapes. Leave most areas unfilled; use a restrained accent color only when it identifies a focal object. Keep camera framing and negative space deliberate.',
    aiReferenceText:
      'Render the scene as minimal black line art with clear silhouettes, spare facial features, essential environmental contours, generous negative space, and readable gestures. Emphasize the story action using composition and one focal prop. Keep texture and shading extremely limited.',
    avoid:
      'Dense crosshatching, detailed painted backgrounds, realistic skin, heavy gradients, unnecessary decorative marks.',
    combinationRule:
      'Rendering-defining preset. Auto should use a restrained line renderer. If another renderer is explicitly chosen, retain the sparse composition and simplified staging, while describing the result as a reinterpretation.',
    combinationCategory: 'rendering-defining',
    defaultTexture: 'chalkboard',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Plus Jakarta Sans',
    defaultMusicMood: 'minimal-pulse',
    defaultVoice: 'Puck',
    palette: {
      background: '#11141B',
      surface: '#1A1F2B',
      ink: '#F8FAFC',
      accent: '#F59E0B',
      captionText: '#F8FAFC',
      captionOutline: '#090B10',
    },
    previewCardImage: '/assets/presets/cards/styles/B1-minimal-line-art.webp',
    previewMiniImage: '/assets/presets/mini/styles/B1-minimal-line-art.webp',
    showcaseImage: '/src/assets/images/style_b1_minimal_1795548981510.jpg',
  },
  {
    id: 'B2',
    code: 'B2',
    name: 'Colorful Hand-Drawn',
    mode: 'mode-b',
    bestFor: 'Playful stories, wellness, everyday psychology & warm life essays',
    description:
      'A playful illustrated world drawn by hand with colored pencils, markers, or crayons—lively slightly imperfect shapes, visible strokes, warm energy, and organized staging.',
    visualTreatment:
      'Combine loose ink contours with layered colored-pencil or marker fills. Allow mild line wobble and uneven coverage. Choose a small set of vivid complementary colors and maintain that palette across shots. Backgrounds should share the same paper texture and drawing tools as the characters.',
    aiReferenceText:
      'Create a colorful hand-drawn illustration with lively imperfect outlines, visible pencil and marker strokes, warm paper texture, expressive poses, and a coherent bright palette. Keep the action readable and use matching hand-drawn treatment throughout the environment.',
    avoid:
      'Plastic 3D surfaces, mathematically perfect vector edges, random color changes, excessive scribbles that obscure faces.',
    combinationRule:
      'Strongly associated with hand-drawn rendering. With another renderer, transfer the lively shapes and color palette rather than layering incompatible drawing instructions onto the whole prompt.',
    combinationCategory: 'rendering-associated',
    defaultTexture: 'paper-grain',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Nunito',
    defaultMusicMood: 'cozy-pluck',
    defaultVoice: 'Kore',
    palette: {
      background: '#1C222D',
      surface: '#262E3D',
      ink: '#F4F1EA',
      accent: '#38BDF8',
      captionText: '#FFFDF8',
      captionOutline: '#12161E',
    },
    previewCardImage: '/assets/presets/cards/styles/B2-colorful-hand-drawn.webp',
    previewMiniImage: '/assets/presets/mini/styles/B2-colorful-hand-drawn.webp',
  },
  {
    id: 'B3',
    code: 'B3',
    name: 'Retro TV Mystery',
    mode: 'mode-b',
    bestFor: 'Late-night mysteries, analog lore, weird internet stories & uncanny clues',
    description:
      'A nostalgic mystery-adventure direction inspired by mid-century television animation—quiet streets, suspicious clues, architectural silhouettes, and suspense through framing and shadow.',
    visualTreatment:
      'Use simplified graphic shapes, restrained outlines, and a muted teal, olive, rust, cream, and amber palette. Separate flat color areas with deliberate shadows. Allow subtle print grain. Frame characters against atmospheric backgrounds with clear foreground, middle-ground, and distance.',
    aiReferenceText:
      'Stage a retro television mystery with restrained colors, graphic silhouettes, an intriguing focal clue, atmospheric shadow shapes, and a quietly uncanny setting. Use clear cinematic staging and let the selected renderer determine the surface treatment of characters and scenery.',
    avoid:
      'Unmotivated neon, glossy advertising imagery, graphic gore, cluttered clues, arbitrary period changes.',
    combinationRule:
      'Direction-first preset with a classic flat-animation default. Other renderers can preserve its mystery staging, palette, and period cues; a 3D override should not also demand flat 2D surfaces.',
    combinationCategory: 'direction-first',
    defaultTexture: 'crt-scanlines',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'JetBrains Mono',
    defaultMusicMood: 'retro-synth',
    defaultVoice: 'Charon',
    palette: {
      background: '#0C1D24',
      surface: '#122A33',
      ink: '#E2F8F5',
      accent: '#2DD4BF',
      captionText: '#E6FFFA',
      captionOutline: '#061116',
    },
    previewCardImage: '/assets/presets/cards/styles/B3-retro-tv-mystery.webp',
    previewMiniImage: '/assets/presets/mini/styles/B3-retro-tv-mystery.webp',
    showcaseImage: '/src/assets/images/style_b3_retrotv_1795548960420.jpg',
  },
  {
    id: 'B4',
    code: 'B4',
    name: 'Survival Thriller',
    mode: 'mode-b',
    bestFor: 'High-stakes "Would You Survive?", horror rules & thriller countdowns',
    description:
      'A tense survival direction centered on vulnerability, difficult terrain, practical equipment, weather exposure, and immediate physical stakes in an imposing environment.',
    visualTreatment:
      'Favor strong light-dark separation, restricted earthy or cool colors, weathered surfaces, and carefully controlled atmospheric depth. Use close shots for decisions and wider shots to establish danger or isolation. Maintain geographic continuity and keep hazards legible.',
    aiReferenceText:
      'Create a tense survival scene with purposeful action, an imposing environment, practical equipment, restrained colors, dramatic motivated lighting, and clear physical stakes. Express vulnerability through scale, composition, and character posture. Apply the selected rendering style consistently.',
    avoid:
      'Decorative danger with no story function, spotless fashion styling, incoherent geography, excessive gore, mandatory photorealism when a stylized renderer is selected.',
    combinationRule:
      'Compatible with many renderers. Preserve tension and environmental storytelling even when using clay, vector, anime, or pixel rendering.',
    combinationCategory: 'direction-first',
    defaultTexture: 'noir-vignette',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Nunito',
    defaultMusicMood: 'dark-tension',
    defaultVoice: 'Fenrir',
    palette: {
      background: '#0C0D12',
      surface: '#161822',
      ink: '#F1F5F9',
      accent: '#F43F5E',
      captionText: '#FFF7ED',
      captionOutline: '#050608',
    },
    previewCardImage: '/assets/presets/cards/styles/B4-survival-thriller.webp',
    previewMiniImage: '/assets/presets/mini/styles/B4-survival-thriller.webp',
    showcaseImage: '/src/assets/images/style_b4_thriller_1795548959616.jpg',
  },
  {
    id: 'B5',
    code: 'B5',
    name: 'Avatar Explainer',
    mode: 'mode-b',
    bestFor: 'Commentary, tech breakdowns, educational explainers & opinion essays',
    description:
      'A presenter-led communication format where the character guides one clear idea with approachable gestures, simple visual aids, and predictable visual hierarchy.',
    visualTreatment:
      'Use a clean setting, medium or waist-up framing, uncluttered props, and generous space for separately composed labels or diagrams. Give the presenter clear hand gestures and facial expressions. Keep lighting even and backgrounds subordinate to the explanation.',
    aiReferenceText:
      'Create a clear presenter-led explainer scene with an approachable avatar, readable gestures, one central teaching point, and simple supporting visual aids. Leave deliberate space for interface-added text. Keep character and props consistent with the selected renderer.',
    avoid:
      'Busy backgrounds, multiple competing diagrams, tiny generated text, exaggerated dramatic lighting that hides the face, fixed character gender.',
    combinationRule:
      'Format-first preset. Flat vector is a useful default, but any legible character renderer can work. Add precise text and diagrams in the application rather than relying on image generation.',
    combinationCategory: 'format-first',
    defaultTexture: 'clean-matte',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'upper-right-block',
    defaultCaptionFont: 'Plus Jakarta Sans',
    defaultMusicMood: 'minimal-pulse',
    defaultVoice: 'Zephyr',
    palette: {
      background: '#13161F',
      surface: '#1E2331',
      ink: '#F8FAFC',
      accent: '#10B981',
      captionText: '#F8FAFC',
      captionOutline: '#090B10',
    },
    previewCardImage: '/assets/presets/cards/styles/B5-avatar-explainer.webp',
    previewMiniImage: '/assets/presets/mini/styles/B5-avatar-explainer.webp',
  },
  {
    id: 'B6',
    code: 'B6',
    name: 'Meme Story Animation',
    mode: 'mode-b',
    bestFor: 'Viral 9:16 Shorts, chaotic storytimes, comedy roasts & punchy parodies',
    description:
      'A fast, expressive comedy format built around setup, escalation, bold silhouettes, exaggerated reactions, and distinct punchline compositions.',
    visualTreatment:
      'Use bold silhouettes, exaggerated eyes or mouths, strong reaction poses, simple backgrounds, and clear focal props. Keep panels or shots visually uncluttered. Hold the setup long enough to read and make the punchline composition distinct.',
    aiReferenceText:
      'Stage a humorous meme-style story beat with an instantly readable reaction, exaggerated expression, simple environment, and one clear comic situation. Use bold composition and expressive posing while keeping recurring character features consistent.',
    avoid:
      'Unrequested meme captions, copied recognizable meme characters, chaotic unrelated props, expression changes that destroy character identity.',
    combinationRule:
      'Format-first preset with a simple 2D default. Comedy staging can transfer to chibi, clay, stickman, or other renderers without demanding mismatched surfaces.',
    combinationCategory: 'format-first',
    defaultTexture: 'paper-grain',
    defaultLineWeight: 'bold',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Archivo Black',
    defaultMusicMood: 'cozy-pluck',
    defaultVoice: 'Puck',
    palette: {
      background: '#18181B',
      surface: '#27272A',
      ink: '#FAFAFA',
      accent: '#FACC15',
      captionText: '#FFFFFF',
      captionOutline: '#09090B',
    },
    previewCardImage: '/assets/presets/cards/styles/B6-meme-story-animation.webp',
    previewMiniImage: '/assets/presets/mini/styles/B6-meme-story-animation.webp',
  },
  {
    id: 'B7',
    code: 'B7',
    name: 'Pixel Theater',
    mode: 'mode-b',
    bestFor: 'Gaming lore, retro tech history, reflective mini-fables',
    description:
      'A deliberately low-resolution pixel-art world where characters, scenery, props, and effects share one coherent pixel grid like a staged game sprite performance.',
    visualTreatment:
      'Use hard square pixels, consistent apparent pixel size, controlled color ramps, and selective dithering. Simplify faces into readable sprite features. Keep shading stepped, and use pixel clusters rather than smooth gradients. Upscale with nearest-neighbor sampling when preserving the pixel grid.',
    aiReferenceText:
      'Render the entire scene as authentic pixel art with a consistent pixel grid, crisp square pixel clusters, a limited coordinated palette, readable sprite silhouettes, and stepped shading. Apply the same pixel treatment to characters, backgrounds, props, and effects.',
    avoid:
      'Smooth painted faces, antialiased vector edges, mixed pixel scales, blurred enlargement, photoreal textures pasted behind sprites.',
    combinationRule:
      'Rendering-defining preset. Auto should select pixel rendering. Gothic or chibi may modify design, but those characters must still be pixel-rendered. A nonpixel rendering override should be treated as a deliberate reinterpretation.',
    combinationCategory: 'rendering-defining',
    defaultTexture: 'crt-scanlines',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'JetBrains Mono',
    defaultMusicMood: 'retro-synth',
    defaultVoice: 'Kore',
    palette: {
      background: '#14111F',
      surface: '#211C33',
      ink: '#F3E8FF',
      accent: '#F59E0B',
      captionText: '#FEF9C3',
      captionOutline: '#0B0912',
    },
    previewCardImage: '/assets/presets/cards/styles/B7-pixel-theater.webp',
    previewMiniImage: '/assets/presets/mini/styles/B7-pixel-theater.webp',
  },
  {
    id: 'B8',
    code: 'B8',
    name: 'Greek Mythology',
    mode: 'mode-b',
    bestFor: 'Ancient mythology, legendary hubris tales & classical fables',
    description:
      'A mythic direction drawing on ancient Greek storytelling, architecture, drapery, ceremonial objects, and balanced terracotta-and-bronze tableaux.',
    visualTreatment:
      'Use terracotta, black, ivory, ochre, bronze, and restrained gold accents. Favor readable profiles, balanced tableaux, columned spaces, patterned borders where appropriate, and symbolic gestures. The reference default evokes decorated pottery and classical illustration.',
    aiReferenceText:
      'Create a Greek myth-inspired tableau with purposeful classical clothing, recognizable ancient Greek architectural cues, symbolic props, balanced staging, and a restrained terracotta, ivory, bronze, and black palette. Preserve the selected renderer while carrying the mythic atmosphere.',
    avoid:
      'Unrequested modern logos, indiscriminate mixing of cultural motifs, obligatory armor on every character, assuming every scene must be a vase painting.',
    combinationRule:
      'Theme-first preset with a pottery-illustration default. A 3D, anime, or other override can retain the cultural art direction without imitating a flat vase surface.',
    combinationCategory: 'theme-first',
    defaultTexture: 'parchment',
    defaultLineWeight: 'bold',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Plus Jakarta Sans',
    defaultMusicMood: 'mythic-drone',
    defaultVoice: 'Charon',
    palette: {
      background: '#171C28',
      surface: '#23293A',
      ink: '#FDE68A',
      accent: '#D97706',
      captionText: '#FEF3C7',
      captionOutline: '#0D1017',
    },
    previewCardImage: '/assets/presets/cards/styles/B8-greek-mythology.webp',
    previewMiniImage: '/assets/presets/mini/styles/B8-greek-mythology.webp',
    showcaseImage: '/src/assets/images/style_b8_mythology_1795548955938.jpg',
  },

  // MODE A: MODEL ENGINE (Video Prompt Packs for Google Flow / Veo + Local Animatic Preview)
  {
    id: 'A1',
    code: 'A1',
    name: 'Classic Black & White',
    mode: 'mode-a',
    bestFor: 'Fast 30–90s explainers, vintage cinema punchlines & monochrome drama',
    description:
      'A vintage monochrome cartoon direction with clear black-and-white value design, restrained grays, bold silhouettes, and early animated cinema rhythm.',
    visualTreatment:
      'Use strong contour design, readable black masses, light faces or focal areas, and subtle film or paper texture. Maintain clear subject separation without color. Vintage framing and simple theatrical staging can support the effect.',
    aiReferenceText:
      'Create a classic black-and-white cartoon scene with strong silhouette design, expressive staging, deliberate grayscale values, and subtle vintage texture. Ensure the subject and main prop remain readable without color.',
    avoid:
      'Accidental color accents, muddy midtones, heavy film damage, assuming rubber-hose anatomy unless that design is selected.',
    combinationRule:
      'Monochrome direction with a vintage 2D default. Alternative renderers may retain the black-and-white value structure without inheriting rubber-hose proportions.',
    combinationCategory: 'direction-first',
    defaultTexture: 'clean-matte',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Plus Jakarta Sans',
    defaultMusicMood: 'minimal-pulse',
    defaultVoice: 'Puck',
    palette: {
      background: '#090A0D',
      surface: '#15171F',
      ink: '#FFFFFF',
      accent: '#F59E0B',
      captionText: '#FFFFFF',
      captionOutline: '#000000',
    },
    previewCardImage: '/assets/presets/cards/styles/A1-classic-black-and-white.webp',
    previewMiniImage: '/assets/presets/mini/styles/A1-classic-black-and-white.webp',
  },
  {
    id: 'A2',
    code: 'A2',
    name: 'Modern Pop Tech',
    mode: 'mode-a',
    bestFor: 'Creator shorts, tech breakdowns, startup satire & contemporary stories',
    description:
      'A bold contemporary direction combining purposeful technology motifs, graphic geometric energy, and controlled electric accents against clean neutrals.',
    visualTreatment:
      'Use controlled cyan, magenta, violet, or electric blue accents against darker or clean neutral areas. Employ geometric compositions, selective glow, clear edge separation, and simplified interface shapes. Reserve the brightest accent for the focal action.',
    aiReferenceText:
      'Create a modern pop-tech scene with bold geometric composition, controlled electric color accents, selective luminous details, and purposeful technology props. Keep the subject readable and apply the chosen renderer consistently across the scene.',
    avoid:
      'Neon on every surface, unreadable fake interface text, unrelated holograms, excessive bloom, assuming anime is mandatory.',
    combinationRule:
      'Direction-first preset. Anime, vector, cel-shaded, and 3D renderers can all work; keep technology styling separate from anatomy and surface rendering.',
    combinationCategory: 'direction-first',
    defaultTexture: 'clean-matte',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Archivo Black',
    defaultMusicMood: 'minimal-pulse',
    defaultVoice: 'Zephyr',
    palette: {
      background: '#111520',
      surface: '#1C2233',
      ink: '#F8FAFC',
      accent: '#EF4444',
      captionText: '#FFFFFF',
      captionOutline: '#0A0D14',
    },
    previewCardImage: '/assets/presets/cards/styles/A2-modern-pop-tech.webp',
    previewMiniImage: '/assets/presets/mini/styles/A2-modern-pop-tech.webp',
  },
  {
    id: 'A3',
    code: 'A3',
    name: 'Prehistoric Cave',
    mode: 'mode-a',
    bestFor: 'Dark comedy twist shorts, origin parables & ancient stone-wall tales',
    description:
      'A primitive visual storytelling treatment inspired by earthy ochre and charcoal pigment drawings recorded directly on rough textured stone.',
    visualTreatment:
      'Use ochre, charcoal, iron red, and stone colors. Show irregular pigment edges, mineral grain, and simplified overlapping figures. Avoid sophisticated modeled lighting inside the painted figures. Use spacing and symbolic scale to establish importance.',
    aiReferenceText:
      'Represent the scene as prehistoric-inspired pigment art on textured stone, using simple symbolic figures, rough ochre and charcoal marks, irregular mineral edges, and clear essential gestures. Keep the storytelling legible through silhouette and placement.',
    avoid:
      'Modern typography, glossy gradients, polished anatomy, faux claims of archaeological authenticity, a realistic character pasted onto a painted wall.',
    combinationRule:
      'Rendering-defining preset. Auto should use cave-pigment treatment. With another renderer, distinguish a prehistoric setting from cave-painting rendering and label the reinterpretation clearly.',
    combinationCategory: 'rendering-defining',
    defaultTexture: 'parchment',
    defaultLineWeight: 'bold',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Nunito',
    defaultMusicMood: 'mythic-drone',
    defaultVoice: 'Fenrir',
    palette: {
      background: '#221A14',
      surface: '#31251C',
      ink: '#F5E6D3',
      accent: '#EA580C',
      captionText: '#FFF7ED',
      captionOutline: '#140E0A',
    },
    previewCardImage: '/assets/presets/cards/styles/A3-prehistoric-cave.webp',
    previewMiniImage: '/assets/presets/mini/styles/A3-prehistoric-cave.webp',
  },
  {
    id: 'A4',
    code: 'A4',
    name: 'Cozy Storytelling',
    mode: 'mode-a',
    bestFor: 'Slice-of-life vignettes, warm café stories & comforting reflections',
    description:
      'A gentle, inviting narrative direction built around comfort, curiosity, warm amber light, tactile everyday surroundings, and emotional warmth.',
    visualTreatment:
      'Use warm amber light, softened contrast, muted natural colors, tactile materials, and intimate framing. Include a few carefully chosen domestic or neighborhood details. Preserve enough value separation for clear faces and actions.',
    aiReferenceText:
      'Create a cozy storytelling scene with inviting warm light, gentle expressions, comfortable surroundings, meaningful everyday props, and an unhurried composition. Keep the palette harmonious and apply the chosen renderer to the whole world.',
    avoid:
      'Clutter disguised as coziness, overwhelming orange color casts, lifeless expressions, excessive softness that obscures the action.',
    combinationRule:
      'Direction-first preset with a textured storybook default. Clay, paper cutout, stylized 3D, and other gentle renderers can preserve the mood.',
    combinationCategory: 'direction-first',
    defaultTexture: 'paper-grain',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'DM Sans',
    defaultMusicMood: 'cozy-pluck',
    defaultVoice: 'Kore',
    palette: {
      background: '#1E1B18',
      surface: '#2B2622',
      ink: '#FAF3E8',
      accent: '#F59E0B',
      captionText: '#FFFBEB',
      captionOutline: '#12100E',
    },
    previewCardImage: '/assets/presets/cards/styles/A4-cozy-storytelling.webp',
    previewMiniImage: '/assets/presets/mini/styles/A4-cozy-storytelling.webp',
  },
  {
    id: 'A5',
    code: 'A5',
    name: 'Historical Cartoon',
    mode: 'mode-a',
    bestFor: 'Period history shorts, biographies & quirky bite-sized historical stories',
    description:
      'A clear illustrated interpretation of a specified historical place and period using expressive cartoon simplification and consistent period cues.',
    visualTreatment:
      'Establish the date range and location before choosing clothing, buildings, tools, transport, and signage. Use clean caricature, restrained print texture, and purposeful environmental cues. Avoid presenting invented details as documented facts.',
    aiReferenceText:
      'Create a historical cartoon set in the specified period and location, with consistent clothing, architecture, objects, and social context. Use expressive simplified figures, readable visual storytelling, and a cohesive period-inspired palette.',
    avoid:
      'Unintentional anachronisms, mixing centuries, treating Victorian styling as universal history, exaggerated stereotypes used as historical shorthand.',
    combinationRule:
      'Theme-first preset. The renderer controls the material treatment; historical context controls costume, props, and architecture.',
    combinationCategory: 'theme-first',
    defaultTexture: 'parchment',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Plus Jakarta Sans',
    defaultMusicMood: 'mythic-drone',
    defaultVoice: 'Charon',
    palette: {
      background: '#1C1B17',
      surface: '#2A2821',
      ink: '#F4EFE1',
      accent: '#DC2626',
      captionText: '#FEFCE8',
      captionOutline: '#0F0E0B',
    },
    previewCardImage: '/assets/presets/cards/styles/A5-historical-cartoon.webp',
    previewMiniImage: '/assets/presets/mini/styles/A5-historical-cartoon.webp',
  },
  {
    id: 'A6',
    code: 'A6',
    name: 'Amber Noir',
    mode: 'mode-a',
    bestFor: 'Dark psychology, investigative mysteries & late-night city monologues',
    description:
      'A suspenseful cinematic direction dominated by deep charcoal shadows, selective warm golden amber light, strong silhouettes, and atmospheric revelation.',
    visualTreatment:
      'Favor deep charcoal shadows, warm gold highlights, side or back lighting, and a restricted value structure. Window slats, street lamps, rain, or reflections can help establish atmosphere when motivated by the setting. Keep faces and the key clue readable.',
    aiReferenceText:
      'Create an amber noir scene with deep shadow masses, selective golden light, strong silhouettes, suspenseful framing, and one clearly revealed focal detail. Use motivated light sources and consistent rendering across the scene.',
    avoid:
      'Uniform yellow tint, crushed unreadable faces, unrelated detective props, mandatory trench coats or period settings.',
    combinationRule:
      'Direction-first preset. Transfer the palette, lighting pattern, and framing into the chosen renderer; simplify shadows appropriately for flat or pixel artwork.',
    combinationCategory: 'direction-first',
    defaultTexture: 'noir-vignette',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'DM Sans',
    defaultMusicMood: 'dark-tension',
    defaultVoice: 'Fenrir',
    palette: {
      background: '#0D0E12',
      surface: '#171920',
      ink: '#F1F5F9',
      accent: '#F97316',
      captionText: '#FFF7ED',
      captionOutline: '#050507',
    },
    previewCardImage: '/assets/presets/cards/styles/A6-amber-noir.webp',
    previewMiniImage: '/assets/presets/mini/styles/A6-amber-noir.webp',
  },
  {
    id: 'A7',
    code: 'A7',
    name: 'Rubber Hose Animation',
    mode: 'mode-a',
    bestFor: 'Bouncy vintage cartoon comedy, witty financial & work satire',
    description:
      'A vintage cartoon treatment defined by elastic tube-like limbs, simplified rounded bodies, expressive hands, bold clean contours, and theatrical squash-and-stretch posing.',
    visualTreatment:
      'Use curved flexible limbs, simplified joints, strong outlines, large expressive eyes, and clear squash-and-stretch poses. White gloves or pie-cut eyes are optional design cues. Black-and-white is a natural default, but a controlled vintage color palette is also possible.',
    aiReferenceText:
      'Create an original rubber-hose cartoon with bendy tube-like limbs, rounded simplified forms, bold clean contours, expressive hands, and a strong theatrical action pose. Keep props and scenery compatible with the same vintage cartoon language.',
    avoid:
      'Realistic joint anatomy, realistic skin shaders, copied iconic characters, random limb counts, unreadable extreme deformation.',
    combinationRule:
      'Rendering and anatomy-defining preset. Auto should preserve the vintage cartoon treatment. A different renderer can reinterpret the forms only if the result is explicitly intended.',
    combinationCategory: 'rendering-defining',
    defaultTexture: 'paper-grain',
    defaultLineWeight: 'bold',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Archivo Black',
    defaultMusicMood: 'cozy-pluck',
    defaultVoice: 'Puck',
    palette: {
      background: '#1A1916',
      surface: '#282621',
      ink: '#F5F0E6',
      accent: '#EAB308',
      captionText: '#FEF9C3',
      captionOutline: '#0C0B09',
    },
    previewCardImage: '/assets/presets/cards/styles/A7-rubber-hose-animation.webp',
    previewMiniImage: '/assets/presets/mini/styles/A7-rubber-hose-animation.webp',
  },
  {
    id: 'A8',
    code: 'A8',
    name: 'Painted Graphic Novel',
    mode: 'mode-a',
    bestFor: 'Atmospheric mini-films, dramatic story panels & poetic Shorts',
    description:
      'A dramatic illustrated direction combining graphic-novel staging, expressive character acting, selective ink accents, and rich visible painterly brushwork.',
    visualTreatment:
      'Combine controlled brushwork, textured color masses, selective ink accents, and cinematic value design. Detail the focal face, hands, or prop more than the surrounding scenery. Use atmospheric depth without losing the graphic silhouette.',
    aiReferenceText:
      'Create a painted graphic-novel frame with textured brushwork, selective ink definition, expressive character acting, cinematic light, and a clear narrative focal point. Balance painterly surfaces with strong graphic readability.',
    avoid:
      'Uniform detail everywhere, muddy brushwork, over-smoothed digital airbrushing, unnecessary speech balloons or panel borders.',
    combinationRule:
      'Strongly rendering-associated preset. A different renderer should inherit the dramatic staging and selective detail rather than competing with a second full surface treatment.',
    combinationCategory: 'rendering-associated',
    defaultTexture: 'paper-grain',
    defaultLineWeight: 'thin',
    defaultCaptionMode: 'two-line',
    defaultCaptionFont: 'DM Sans',
    defaultMusicMood: 'cozy-pluck',
    defaultVoice: 'Kore',
    palette: {
      background: '#131C24',
      surface: '#1D2B37',
      ink: '#F1F5F9',
      accent: '#38BDF8',
      captionText: '#F8FAFC',
      captionOutline: '#090F14',
    },
    previewCardImage: '/assets/presets/cards/styles/A8-painted-graphic-novel.webp',
    previewMiniImage: '/assets/presets/mini/styles/A8-painted-graphic-novel.webp',
  },
  // EXPANSION PACK (E1–E6)
  {
    id: 'E1',
    code: 'E1',
    name: 'Block World · Roblox-Inspired',
    mode: 'mode-b',
    bestFor: 'Playful game worlds, Roblox-style stories, comedy challenges & friendly adventures',
    description:
      'A playful modular game world built from broad cuboid forms, readable avatar silhouettes, clean toy-like materials, and simplified architecture. Characters and environments share the same block construction (a block-avatar aesthetic rather than a tiny-voxel world).',
    visualTreatment:
      'Use large rectangular body segments, simplified printed facial features, broad surfaces, clear color blocking, and soft game-like shadows. Buildings, vegetation, vehicles, and props use compatible modular shapes. Favor friendly readable staging over realistic surface detail.',
    aiReferenceText:
      'Render the entire scene as a playful modular block-built game world, with chunky cuboid avatars, simple expressive printed faces, clean stylized materials, bold coordinated colors, modular architecture, and clear soft lighting. Preserve the character identity through stable clothing colors and silhouette.',
    avoid:
      'Realistic skin or fingers, tiny voxel noise, detailed cloth simulation, inconsistent block scale, copied game UI or logos.',
    combinationRule:
      'Auto pairs with Block Avatar. A different renderer is a deliberate reinterpretation; preserve modular world design without simultaneously demanding incompatible anatomy.',
    combinationCategory: 'rendering-defining',
    defaultTexture: 'clean-matte',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Archivo Black',
    defaultMusicMood: 'cozy-pluck',
    defaultVoice: 'bram',
    defaultCharacterArtStyle: 'block-avatar',
    palette: {
      background: '#1E2A4A',
      surface: '#2A3A63',
      ink: '#FFF7ED',
      accent: '#F59E0B',
      captionText: '#FFFFFF',
      captionOutline: '#111827',
    },
    previewCardImage: '/assets/presets/cards/styles/E1-block-world-roblox-inspired.webp',
    previewMiniImage: '/assets/presets/mini/styles/E1-block-world-roblox-inspired.webp',
  },
  {
    id: 'E2',
    code: 'E2',
    name: 'Urban Crime Comic · GTA-Inspired',
    mode: 'mode-a',
    bestFor: 'Satirical city stories, dramatic crime-fiction essays, urban legends & bold commentary',
    description:
      'An original urban editorial illustration inspired by crime-game loading-screen art. It uses believable adult anatomy, confident contour drawing, hard graphic shadow masses, and cinematic city staging (illustration, not realistic gameplay footage).',
    visualTreatment:
      'Use bold black contours, selective interior linework, warm orange and cool teal color relationships, architectural silhouettes, and strong side light. Clothing and urban details establish character and place. Crime, weapons, cars, and violence are not mandatory subjects.',
    aiReferenceText:
      'Create an original urban graphic illustration with believable character anatomy, bold confident black outlines, flat rich color areas, hard-edged cinematic shadows, expressive poses, and purposeful city details. Use a restrained warm-cool palette and a clear narrative focal point.',
    avoid:
      'Photorealistic gameplay rendering, copied protagonists or promotional artwork, excessive grit, mandatory guns, detailed gradients that erase the graphic finish.',
    combinationRule:
      'Auto pairs with Urban Crime Comic character rendering. With another renderer retain urban mood and staging while replacing the ink surface treatment.',
    combinationCategory: 'rendering-associated',
    defaultTexture: 'paper-grain',
    defaultLineWeight: 'bold',
    defaultCaptionMode: 'two-line',
    defaultCaptionFont: 'Archivo Black',
    defaultMusicMood: 'dark-tension',
    defaultVoice: 'gareth',
    defaultCharacterArtStyle: 'urban-crime-comic',
    palette: {
      background: '#141B24',
      surface: '#1F2C38',
      ink: '#111318',
      accent: '#F97316',
      captionText: '#FFFBEB',
      captionOutline: '#090B0E',
    },
    previewCardImage: '/assets/presets/cards/styles/E2-urban-crime-comic-gta-inspired.webp',
    previewMiniImage: '/assets/presets/mini/styles/E2-urban-crime-comic-gta-inspired.webp',
  },
  {
    id: 'E3',
    code: 'E3',
    name: 'Voxel Adventure',
    mode: 'mode-b',
    bestFor: 'Voxel survival stories, building adventures, gaming lore & geometric explainers',
    description:
      'A three-dimensional world assembled from many small cubic units. Stepped contours, voxel-built terrain, and geometric light define the medium. Characters, structures, foliage, and props appear constructed at a coherent voxel scale.',
    visualTreatment:
      'Use visible cube clusters, stepped hair and clothing contours, economical facial pixels on volumetric forms, and restricted material variation. Light the cubic volumes coherently; preserve readable silhouettes rather than burying the subject in tiny blocks.',
    aiReferenceText:
      'Build the complete scene from small three-dimensional cubic voxels, with coherent voxel scale, stepped silhouettes, cubic terrain and props, simplified expressive characters, and warm directional light. Keep the main action legible through clear color separation.',
    avoid:
      'Large smooth block-avatar limbs, smooth organic skin, random cube sizes, pixel-flat backgrounds behind volumetric characters, accidental melted geometry.',
    combinationRule:
      'Auto pairs with Voxel Character. Gothic, chibi, or other design traits must be translated into voxels rather than pasted in using another surface treatment.',
    combinationCategory: 'rendering-defining',
    defaultTexture: 'clean-matte',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Archivo Black',
    defaultMusicMood: 'retro-synth',
    defaultVoice: 'bram',
    defaultCharacterArtStyle: 'voxel-character',
    palette: {
      background: '#231D35',
      surface: '#322A4B',
      ink: '#FFFBEB',
      accent: '#FB923C',
      captionText: '#FFFFFF',
      captionOutline: '#161124',
    },
    previewCardImage: '/assets/presets/cards/styles/E3-voxel-adventure.webp',
    previewMiniImage: '/assets/presets/mini/styles/E3-voxel-adventure.webp',
  },
  {
    id: 'E4',
    code: 'E4',
    name: 'Neon Cyberpunk',
    mode: 'mode-a',
    bestFor: 'Sci-fi mysteries, future-tech explainers, AI/cyber essays & high-contrast drama',
    description:
      'A near-future urban direction built around technological density, striking silhouettes, and selective neon light. Supports mystery, adventure, commentary, or drama without forcing every object to glow.',
    visualTreatment:
      'Use dark structural masses, cyan and magenta accents, restrained warm highlights, layered city depth, and reflections only on appropriate surfaces. Make technology props relevant to the action. Keep faces readable and avoid letting background signage dominate.',
    aiReferenceText:
      'Stage a near-future cyberpunk city scene with layered original architecture, selective cyan and magenta lighting, purposeful technology details, strong silhouette separation, and a clear character action. Apply the selected renderer consistently to the entire world.',
    avoid:
      'Unreadable pseudo-text everywhere, continuous bloom, mandatory rain, neon outlines on every object, unrelated holograms, lost facial detail.',
    combinationRule:
      'Direction-first preset. Neon Cel-Shaded Hero is the preview default; vector, voxel, or 3D can also work when the lighting is adapted to that renderer.',
    combinationCategory: 'direction-first',
    defaultTexture: 'crt-scanlines',
    defaultLineWeight: 'classic',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Plus Jakarta Sans',
    defaultMusicMood: 'retro-synth',
    defaultVoice: 'lucian',
    defaultCharacterArtStyle: 'neon-cel-shaded-hero',
    palette: {
      background: '#0D0B1F',
      surface: '#1A163A',
      ink: '#E2E8F0',
      accent: '#22D3EE',
      captionText: '#F8FAFC',
      captionOutline: '#090714',
    },
    previewCardImage: '/assets/presets/cards/styles/E4-neon-cyberpunk.webp',
    previewMiniImage: '/assets/presets/mini/styles/E4-neon-cyberpunk.webp',
  },
  {
    id: 'E5',
    code: 'E5',
    name: 'Comic Halftone Pop',
    mode: 'mode-b',
    bestFor: 'Pop-culture breakdowns, punchy visual essays, energetic comedy & viral Shorts',
    description:
      'A vibrant printed-comic treatment using bold ink, visible halftone patterning, flat color masses, and energetic composition where shape and contrast carry the story.',
    visualTreatment:
      'Choose a controlled cyan, magenta, yellow, black, and paper-white palette. Use confident contours and selective dot screens in shadow or color areas. Keep dot scale coherent across a shot. Reserve burst shapes and exaggerated perspective for motivated emphasis.',
    aiReferenceText:
      'Render the scene as an original vivid pop-comic illustration with confident black ink contours, limited process-color blocks, hard graphic shadows, visible controlled halftone dots, and expressive narrative staging. Keep faces and focal objects crisp and readable.',
    avoid:
      'Photographic textures, tiny noisy dots obscuring expressions, random speech balloons, copied superhero designs, mandatory comic borders.',
    combinationRule:
      'Auto pairs with Halftone Comic Character. If another renderer is explicit, apply a restrained shared print finish or preserve only the palette and composition; do not stack conflicting full rendering prompts.',
    combinationCategory: 'rendering-associated',
    defaultTexture: 'paper-grain',
    defaultLineWeight: 'bold',
    defaultCaptionMode: 'single-line',
    defaultCaptionFont: 'Archivo Black',
    defaultMusicMood: 'minimal-pulse',
    defaultVoice: 'noelle',
    defaultCharacterArtStyle: 'halftone-comic',
    palette: {
      background: '#FFFDF7',
      surface: '#FEF08A',
      ink: '#111111',
      accent: '#EC4899',
      captionText: '#FFFFFF',
      captionOutline: '#111111',
    },
    previewCardImage: '/assets/presets/cards/styles/E5-comic-halftone-pop.webp',
    previewMiniImage: '/assets/presets/mini/styles/E5-comic-halftone-pop.webp',
  },
  {
    id: 'E6',
    code: 'E6',
    name: 'Isometric Miniature World',
    mode: 'mode-b',
    bestFor: 'City & systems explainers, cozy storytelling, history dioramas & spatial breakdowns',
    description:
      'A carefully arranged miniature environment presented with an elevated, approximately isometric camera. Spatial relationships and visible layout are central to the storytelling, resembling a crafted city diorama.',
    visualTreatment:
      'Use consistent parallel-projection cues, readable building footprints, simplified matte materials, soft contact shadows, and a controlled miniature scale. Keep characters large enough to understand within the environment. Avoid strong lens convergence when an isometric view is requested.',
    aiReferenceText:
      'Compose a coherent isometric miniature diorama with an elevated three-quarter camera, controlled parallel spatial relationships, tactile simplified materials, carefully arranged props, readable tiny characters, and soft directional lighting. Make the scene action understandable at the chosen scale.',
    avoid:
      'Extreme perspective distortion, random camera-angle changes, enormous props beside tiny cast, excessive tilt-shift blur, compulsory floating platforms.',
    combinationRule:
      'Auto pairs with Miniature Diorama Character. Isometric is primarily a camera and staging rule; it can also work with vector, paper, or voxel rendering if applied coherently.',
    combinationCategory: 'direction-first',
    defaultTexture: 'clean-matte',
    defaultLineWeight: 'thin',
    defaultCaptionMode: 'two-line',
    defaultCaptionFont: 'Nunito',
    defaultMusicMood: 'cozy-pluck',
    defaultVoice: 'nadine',
    defaultCharacterArtStyle: 'miniature-diorama',
    palette: {
      background: '#1E293B',
      surface: '#334155',
      ink: '#F8FAFC',
      accent: '#F59E0B',
      captionText: '#FFFFFF',
      captionOutline: '#0F172A',
    },
    previewCardImage: '/assets/presets/cards/styles/E6-isometric-miniature-world.webp',
    previewMiniImage: '/assets/presets/mini/styles/E6-isometric-miniature-world.webp',
  },
];

export const VOICE_PRESETS: Array<{
  name: GeminiVoiceName;
  vibe: string;
  bestFor: string;
}> = [
  { name: 'Puck', vibe: 'Witty, bright & nimble', bestFor: 'Comedy explainers, Casually Explained & meme stories' },
  { name: 'Charon', vibe: 'Deep, grounded & authoritative', bestFor: 'Mythology, history & serious documentaries' },
  { name: 'Kore', vibe: 'Warm, clear & articulate', bestFor: 'Psychology, cozy stories & clear tutorials' },
  { name: 'Fenrir', vibe: 'Intense, gravelly & suspenseful', bestFor: 'Survival thrillers, dark psychology & horror rules' },
  { name: 'Zephyr', vibe: 'Modern, conversational & crisp', bestFor: 'Tech commentary, creator essays & daily briefs' },
];

export const HOOK_STRATEGIES: Array<{ id: HookStrategy; label: string; description: string }> = [
  { id: 'curiosity-gap', label: 'Curiosity Gap', description: 'Open with an unresolved question viewers must watch to settle.' },
  { id: 'visual-contradiction', label: 'Visual Contradiction', description: 'Pair a calm line with an absurd or alarming stickman visual.' },
  { id: 'countdown-stakes', label: 'Countdown Stakes', description: 'Put a ticking clock or survival rule on screen within 2 seconds.' },
  { id: 'relatable-confession', label: 'Relatable Confession', description: 'Call out a hyper-specific quirk everyone secretly does.' },
  { id: 'myth-bust', label: 'Myth Bust', description: 'Flip a popular belief upside down immediately in line one.' },
  { id: 'plot-twist', label: 'Cold Open Twist', description: 'Start in the middle of disaster, then rewind to explain how.' },
];

export const STORY_STRUCTURES: Array<{ id: StoryStructure; label: string }> = [
  { id: 'three-act', label: 'Classic 3-Act Narrative' },
  { id: 'survival-rules', label: 'Escalating Survival Rules' },
  { id: 'problem-twist-payoff', label: 'Setup → Escalation → Twist Payoff' },
  { id: 'countdown-list', label: 'High-Retention Ranked Countdown' },
  { id: 'deadpan-essay', label: 'Deadpan Visual Metaphor Essay' },
];

export const SFX_OPTIONS: Array<{ id: SfxCue; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'pop', label: 'Pop (Reveal)' },
  { id: 'tap', label: 'Tap (Pointer)' },
  { id: 'paper', label: 'Paper Rustle' },
  { id: 'whoosh', label: 'Whoosh (Transition)' },
  { id: 'chime', label: 'Chime (Insight)' },
  { id: 'thud', label: 'Deep Thud (Impact)' },
  { id: 'glitch', label: 'Analog Glitch' },
  { id: 'tension-hit', label: 'Tension Hit' },
];

export const MUSIC_MOODS: Array<{
  id: MusicMood;
  label: string;
  description: string;
  audioUrl?: string;
}> = [
  { id: 'none', label: 'Voice Only (No Music)', description: 'Pure voiceover and synchronized SFX.' },
  {
    id: 'cozy-pluck',
    label: 'Warm Storytelling Lo-Fi',
    description: 'Cozy Rhodes chords & soft plucks for story & survival timelines.',
    audioUrl: '/assets/bgm/story-lofi.wav',
  },
  {
    id: 'fun-upbeat',
    label: 'Fun & Upbeat Plucks',
    description: 'Bouncy marimba groove for lighthearted comedy & viral comparisons.',
    audioUrl: '/assets/bgm/fun-upbeat.wav',
  },
  {
    id: 'minimal-pulse',
    label: 'Exciting Momentum Pulse',
    description: 'Energetic driving pulse beneath fast-moving explainers & countdowns.',
    audioUrl: '/assets/bgm/exciting-pulse.wav',
  },
  {
    id: 'nature-camp',
    label: 'Forest & Campfire Ambience',
    description: 'Gentle warm acoustic bed for outdoor survival & nature journeys.',
    audioUrl: '/assets/bgm/nature-camp.wav',
  },
  {
    id: 'dark-tension',
    label: 'Curious Mystery Bed',
    description: 'Subtle investigative pulse for thrillers, mysteries & what-if videos.',
    audioUrl: '/assets/bgm/mystery-tension.wav',
  },
  {
    id: 'retro-synth',
    label: 'Retro Analog Pulse',
    description: 'Warm driving synth rhythm for tech & nostalgia stories.',
    audioUrl: '/assets/bgm/exciting-pulse.wav',
  },
  {
    id: 'mythic-drone',
    label: 'Mythic Hall Ambience',
    description: 'Atmospheric low-end bed for ancient history and mythology.',
    audioUrl: '/assets/bgm/mystery-tension.wav',
  },
];

export function getMusicMoodAudioUrl(mood?: MusicMood): string | undefined {
  if (!mood || mood === 'none') return undefined;
  return MUSIC_MOODS.find((m) => m.id === mood)?.audioUrl || '/assets/bgm/story-lofi.wav';
}

export const NICHE_PRESETS: Array<{
  niche: string;
  channelName: string;
  styleId: StyleId;
  toneStyle: string;
  targetAudience: string;
  hookStrategy: HookStrategy;
  storyStructure: StoryStructure;
  sampleTopic: string;
}> = [
  {
    niche: 'Survival Thriller',
    channelName: '3 AM Survival Protocol',
    styleId: 'B4',
    toneStyle: 'Tense, atmospheric, concise second-person suspense',
    targetAudience: '16–34 YouTube thriller, horror & what-if storytelling fans',
    hookStrategy: 'countdown-stakes',
    storyStructure: 'survival-rules',
    sampleTopic: 'You wake up on a night train that never stops at any station—3 rules to make it to sunrise.',
  },
  {
    niche: 'Psychology & Comedy',
    channelName: 'Everyday Brain Glitches',
    styleId: 'B1',
    toneStyle: 'Dry, deadpan, witty visual metaphors in the style of Casually Explained',
    targetAudience: '18–35 curious adults, students & office procrastinators',
    hookStrategy: 'relatable-confession',
    storyStructure: 'deadpan-essay',
    sampleTopic: 'Why your brain suddenly remembers an embarrassing moment from 2014 the exact second you try to sleep.',
  },
  {
    niche: 'Greek Mythology',
    channelName: 'Hubris & Bronze',
    styleId: 'B8',
    toneStyle: 'Punchy, wry mythic storytelling with modern comedic understatement',
    targetAudience: '18–40 history, mythology & animated lore enthusiasts',
    hookStrategy: 'plot-twist',
    storyStructure: 'three-act',
    sampleTopic: 'How King Sisyphus tricked Death twice and turned eternity into the worst gym routine in history.',
  },
  {
    niche: 'Retro Internet Mystery',
    channelName: 'Channel Zero After Midnight',
    styleId: 'B3',
    toneStyle: 'Eerie, curious, late-night investigative storyteller',
    targetAudience: '18–34 internet mystery, lost media & retro nostalgia viewers',
    hookStrategy: 'curiosity-gap',
    storyStructure: 'problem-twist-payoff',
    sampleTopic: 'The strange 1997 local weather broadcast that predicted tomorrow’s headlines word for word.',
  },
  {
    niche: 'Viral Meme Shorts',
    channelName: 'Stickman Chaos Daily',
    styleId: 'B6',
    toneStyle: 'Fast, punchy, exaggerated comedy timing for high-replay Shorts',
    targetAudience: '15–28 YouTube Shorts & TikTok comedy viewers',
    hookStrategy: 'visual-contradiction',
    storyStructure: 'problem-twist-payoff',
    sampleTopic: 'Ordering a simple black coffee in 2026 vs accidentally signing a 30-year mortgage.',
  },
];

export function getStyleById(styleId: StyleId): StyleDefinition {
  return STYLE_CATALOG.find((s) => s.id === styleId) ?? STYLE_CATALOG[0];
}

export interface ProductionModePreset {
  id: ProductionMode;
  label: string;
  badge: string;
  costProfile: string;
  description: string;
  editingBehavior: string;
  preferredStageStyles: StageMotionStyle[];
  avgSecPerShotShort: number;
  avgSecPerShotLong: number;
  aiVideoShare: number; // fraction of shots recommended for AI video clips
  directorRules: string;
}

export const PRODUCTION_MODES: ProductionModePreset[] = [
  {
    id: 'animated-visual-essay',
    label: 'Animated Visual Essay',
    badge: 'Recommended Default',
    costProfile: 'Balanced',
    description:
      'Diagrams, expressive character poses, detail inserts, layered parallax scenes, and selective AI action clips.',
    editingBehavior:
      'Alternates establishing frames with detail inserts, cause-and-effect process diagrams, layered prop entrances, and 2–3 selective hero AI clips.',
    preferredStageStyles: [
      'layered-parallax',
      'kinetic-diagram',
      'standard-cinematic',
      'split-comparison',
      'progressive-reveal',
    ],
    avgSecPerShotShort: 4.2,
    avgSecPerShotLong: 6.0,
    aiVideoShare: 0.18,
    directorRules:
      'Mix visual explanation (process diagrams, split comparisons, detail inserts) with recurring character reactions and layered scenes. Reserve AI video clips only for the opening hook or physical transformations.',
  },
  {
    id: 'moving-storybook',
    label: 'Moving Storybook (Lateral Scroll)',
    badge: 'Sideways Flow',
    costProfile: 'Low–Medium',
    description:
      'Illustrated scenes that glide sideways as the story unfolds, with progressive curtain reveals, parallax depth, and warm pacing.',
    editingBehavior:
      'Uses motivated lateral horizontal scrolling across scenes, gentle progressive left-to-right reveals, and layered foreground/background parallax rather than jarring jump cuts.',
    preferredStageStyles: [
      'lateral-story-scroll',
      'progressive-reveal',
      'layered-parallax',
      'standard-cinematic',
    ],
    avgSecPerShotShort: 5.0,
    avgSecPerShotLong: 7.2,
    aiVideoShare: 0.1,
    directorRules:
      'Choreograph continuous sideways story progression (lateral-story-scroll) and progressive reveals so each narration beat unfolds visually across the frame with restrained transitions and emotional warmth.',
  },
  {
    id: 'timeline-scroll-strip',
    label: 'Timeline Side-Scroll Cards (50 Days / Progression)',
    badge: 'Side-Scroll Strip',
    costProfile: 'Low',
    description:
      'Viral multi-column horizontal scrolling cards with colored top day/time banners, editable titles & mini captions, chained character/world consistency, and fluent voiceover + looped BGM.',
    editingBehavior:
      'Panel 1 slides in, Panel 2 slides in, Panel 3 completes the frame, and Panel 4+ smoothly glides the entire strip sideways to fit your exact runtime — with programmatic colored top banners & captions.',
    preferredStageStyles: ['lateral-story-scroll'],
    avgSecPerShotShort: 5.0,
    avgSecPerShotLong: 6.0,
    aiVideoShare: 0.0,
    directorRules:
      'Design a continuous horizontal timeline strip (Day 1..N or Hour 1..N) locking the exact same character and core location across every panel while evolving only atmosphere, wear, mood, and story props. Keep narration fluent and gradual with breathing pauses rather than repeating every day label mechanically.',
  },
  {
    id: 'character-comedy',
    label: 'Character Comedy & Reactions',
    badge: 'Punchy Cuts',
    costProfile: 'Medium',
    description:
      'Expressive character acting, rapid reaction cuts, pose swaps, prop gags, and held comedic punchlines.',
    editingBehavior:
      'Alternates setup frames, exaggerated character reaction close-ups, split-screen contradictions, and snappy comedic timing with deliberate punchline holds.',
    preferredStageStyles: [
      'standard-cinematic',
      'layered-parallax',
      'split-comparison',
      'kinetic-diagram',
    ],
    avgSecPerShotShort: 3.6,
    avgSecPerShotLong: 5.2,
    aiVideoShare: 0.22,
    directorRules:
      'Drive humor through reaction cuts, visual contradictions, changing prop states, and clear setup → escalation → held payoff beats. Never repeat the same camera crop twice in a row.',
  },
  {
    id: 'mystery-documentary',
    label: 'Mystery Documentary',
    badge: 'Atmospheric',
    costProfile: 'Low–Medium',
    description:
      'Evidence detail inserts, investigative maps/diagrams, atmospheric builds, and deliberate tension reveals.',
    editingBehavior:
      'Pairs moody establishing views with razor-sharp evidence inserts, progressive reveals, deliberate tension holds, and measured scale reveals.',
    preferredStageStyles: [
      'progressive-reveal',
      'layered-parallax',
      'lateral-story-scroll',
      'kinetic-diagram',
      'standard-cinematic',
    ],
    avgSecPerShotShort: 4.8,
    avgSecPerShotLong: 6.8,
    aiVideoShare: 0.14,
    directorRules:
      'Build intrigue with visual clues, detail inserts, progressive reveals, and purposeful holds before revealing the twist. Keep transitions atmospheric (fade, dip-black, clean cuts).',
  },
  {
    id: 'high-energy-explainer',
    label: 'High-Energy Explainer',
    badge: 'Fast Retention',
    costProfile: 'Low–Medium',
    description:
      'Rapid visual transformations, bold comparisons, kinetic diagram steps, and continuous information progression.',
    editingBehavior:
      'High visual density with fast shot functions (comparison → process diagram → detail insert → reaction → scale reveal) and snappy transitions.',
    preferredStageStyles: [
      'kinetic-diagram',
      'split-comparison',
      'layered-parallax',
      'progressive-reveal',
      'standard-cinematic',
    ],
    avgSecPerShotShort: 3.3,
    avgSecPerShotLong: 4.8,
    aiVideoShare: 0.16,
    directorRules:
      'Every 3–4 seconds must introduce NEW visual information (a comparison, diagram step, prop state change, or scale shift)—never decorative zoom on an unchanged frame.',
  },
  {
    id: 'cinematic-hybrid',
    label: 'Cinematic Hybrid (AI Action)',
    badge: 'Premium Motion',
    costProfile: 'Higher',
    description:
      'Hero AI-animated action & transformation clips woven with dramatic environments, scale reveals, and selective motion graphics.',
    editingBehavior:
      'Allocates AI video clips to major physical actions, opening hooks, and climax reveals while using layered parallax & lateral scrolls for connecting beats.',
    preferredStageStyles: [
      'standard-cinematic',
      'layered-parallax',
      'lateral-story-scroll',
      'progressive-reveal',
    ],
    avgSecPerShotShort: 4.4,
    avgSecPerShotLong: 6.2,
    aiVideoShare: 0.35,
    directorRules:
      'Direct cinematic visual progression with clear establishing → action → reaction → scale-reveal arcs; flag the top 30–35% physical movement & transformation beats for selective AI video clips.',
  },
];

export function getProductionModeById(id?: ProductionMode): ProductionModePreset {
  return PRODUCTION_MODES.find((m) => m.id === id) ?? PRODUCTION_MODES[0];
}

export const BUDGET_TIER_OPTIONS: Array<{
  id: BudgetTier;
  label: string;
  desc: string;
  aiVideoMultiplier: number;
}> = [
  {
    id: 'economy',
    label: 'Economy',
    desc: 'Max deterministic motion, layered scrolls & diagrams; 0–1 AI clip',
    aiVideoMultiplier: 0.35,
  },
  {
    id: 'balanced',
    label: 'Balanced (Recommended)',
    desc: 'Crisp full-scene images + layered motion + selective AI clips for hook & payoff',
    aiVideoMultiplier: 1.0,
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    desc: 'Higher shot coverage + more AI-animated hero action & transformation clips',
    aiVideoMultiplier: 1.65,
  },
];

export const SHOT_FUNCTION_OPTIONS: Array<{
  id: ShotFunction;
  label: string;
  shortLabel: string;
  purpose: string;
}> = [
  { id: 'establishing', label: 'Establishing View', shortLabel: 'Establish', purpose: 'Introduce the world, setting, or starting situation' },
  { id: 'action', label: 'Action Beat', shortLabel: 'Action', purpose: 'Show physical movement, interaction, or something actively happening' },
  { id: 'detail-insert', label: 'Detail Insert', shortLabel: 'Insert', purpose: 'Close-up on a clue, prop state, mechanism, or specific evidence' },
  { id: 'reaction', label: 'Character Reaction', shortLabel: 'Reaction', purpose: 'Communicate emotion, disbelief, dread, or comedy' },
  { id: 'comparison', label: 'Comparison / Contrast', shortLabel: 'Compare', purpose: 'Make a before/after or A-vs-B difference instantly clear' },
  { id: 'process-diagram', label: 'Process / Mechanism', shortLabel: 'Diagram', purpose: 'Explain cause-and-effect, rules, or progressive assembly' },
  { id: 'scale-reveal', label: 'Scale Reveal', shortLabel: 'Reveal', purpose: 'Pull back or reveal an escalating consequence at larger scale' },
  { id: 'payoff', label: 'Payoff / Resolution', shortLabel: 'Payoff', purpose: 'Deliver the final twist, callback, or satisfying conclusion' },
];

export const STAGE_MOTION_STYLE_OPTIONS: Array<{
  id: StageMotionStyle;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  {
    id: 'standard-cinematic',
    label: 'Standard Cinematic Motion',
    shortLabel: 'Cinematic',
    desc: 'Full-frame camera push/pull/drift + atmospheric VFX',
  },
  {
    id: 'lateral-story-scroll',
    label: 'Sideways Story Scroll',
    shortLabel: 'Side Scroll',
    desc: 'Continuous horizontal panorama glide as the story unfolds sideways',
  },
  {
    id: 'layered-parallax',
    label: 'Layered 2.5D Parallax',
    shortLabel: 'Parallax',
    desc: 'Foreground prop/callout layer moves faster than background for depth',
  },
  {
    id: 'progressive-reveal',
    label: 'Progressive Curtain Reveal',
    shortLabel: 'Reveal Wipe',
    desc: 'Smooth directional veil/wipe unveiling the illustration beat by beat',
  },
  {
    id: 'split-comparison',
    label: 'Split Comparison Frame',
    shortLabel: 'Compare',
    desc: 'Before/After or A-vs-B graphic divider with animated emphasis',
  },
  {
    id: 'kinetic-diagram',
    label: 'Kinetic Beat Diagram',
    shortLabel: 'Diagram',
    desc: 'Deterministic animated step progression (Start → Change → Result)',
  },
];

export interface CoveragePlan {
  contentFormat: ContentFormat;
  formatLabel: string;
  recommendedSceneCount: number;
  maxLlmBatchShots: number;
  avgSecPerShot: number;
  sequenceCount: number;
  recommendedAiVideoShots: number;
  recommendedAiVideoSec: number;
  planningNote: string;
}

/**
 * Automatic Coverage Planner: replaces naive fixed 6-8 shot counts with
 * format-aware shot coverage across 30s Shorts, 2-8 min Mid-Form, and 15-45 min Long-Form.
 */
export function planCoverageForProject(params: {
  targetDurationSec: number;
  productionMode?: ProductionMode;
  pacing?: ProjectConfig['pacing'];
  budgetTier?: BudgetTier;
}): CoveragePlan {
  const dur = Math.max(15, Number(params.targetDurationSec) || 60);
  const mode = getProductionModeById(params.productionMode);
  const pacing = params.pacing || 'balanced';
  const budgetTier = params.budgetTier || 'balanced';
  const budgetMult =
    BUDGET_TIER_OPTIONS.find((b) => b.id === budgetTier)?.aiVideoMultiplier ?? 1.0;

  const contentFormat: ContentFormat =
    dur <= 95 ? 'short' : dur <= 480 ? 'mid-form' : 'long-form';

  const pacingFactor = pacing === 'fast' ? 0.82 : pacing === 'contemplative' ? 1.22 : 1.0;
  const baseSecPerShot =
    contentFormat === 'short'
      ? mode.avgSecPerShotShort * pacingFactor
      : contentFormat === 'mid-form'
        ? ((mode.avgSecPerShotShort + mode.avgSecPerShotLong) / 2) * pacingFactor
        : mode.avgSecPerShotLong * pacingFactor * 1.15;

  // Keep single-pass storyboard generation crisp & reliable while preventing stagnant 25-40s slides:
  // Shorts (<=95s): 8–22 shots (~3.5–5.5s each)
  // Mid-form (2–8 min): 16–36 directed shots (each expandable via AI Beat Expansion)
  // Long-form (10–45 min): 24–48 structured sequence shots + chapter beats
  const rawIdeal = Math.round(dur / Math.max(2.8, baseSecPerShot));
  let recommendedSceneCount: number;
  let sequenceCount: number;
  let formatLabel: string;
  let planningNote: string;

  if (contentFormat === 'short') {
    recommendedSceneCount = Math.max(8, Math.min(22, rawIdeal));
    sequenceCount = Math.max(3, Math.min(5, Math.round(recommendedSceneCount / 4)));
    formatLabel = 'Short-Form (<=95s)';
    planningNote = `Dynamic Short pacing: ${recommendedSceneCount} varied shots (~${(dur / recommendedSceneCount).toFixed(1)}s/shot) alternating establishing, inserts, reactions, and reveals so nothing sits static.`;
  } else if (contentFormat === 'mid-form') {
    recommendedSceneCount = Math.max(14, Math.min(34, Math.round(rawIdeal * 0.65)));
    sequenceCount = Math.max(4, Math.min(8, Math.round(dur / 50)));
    formatLabel = 'Mid-Form Visual Essay (2–8 min)';
    planningNote = `${sequenceCount} story sequences across ${recommendedSceneCount} directed shots (~${(dur / recommendedSceneCount).toFixed(1)}s avg), pairing layered parallax/scrolls with selective AI clips.`;
  } else {
    recommendedSceneCount = Math.max(22, Math.min(44, Math.round(rawIdeal * 0.25)));
    sequenceCount = Math.max(6, Math.min(14, Math.round(dur / 180)));
    formatLabel = 'Long-Form Chaptered Essay / Doc (10–45 min)';
    planningNote = `Chaptered long-form blueprint (${sequenceCount} chapters, ${recommendedSceneCount} anchor sequence shots). Expand individual chapters with AI Beat Split & reusable diagrams instead of generating every second as AI video.`;
  }

  const avgSecPerShot = Number((dur / Math.max(1, recommendedSceneCount)).toFixed(1));
  const rawAiShots = Math.round(recommendedSceneCount * mode.aiVideoShare * budgetMult);
  const recommendedAiVideoShots =
    budgetTier === 'economy'
      ? Math.min(1, rawAiShots)
      : Math.max(1, Math.min(Math.max(2, Math.floor(recommendedSceneCount * 0.4)), rawAiShots));
  const recommendedAiVideoSec = Math.min(
    Math.round(dur * 0.45),
    recommendedAiVideoShots * (contentFormat === 'short' ? 4 : 5)
  );

  return {
    contentFormat,
    formatLabel,
    recommendedSceneCount,
    maxLlmBatchShots: recommendedSceneCount,
    avgSecPerShot,
    sequenceCount,
    recommendedAiVideoShots,
    recommendedAiVideoSec,
    planningNote,
  };
}

export function getMediaDirectionMode(
  config?: Partial<Pick<ProjectConfig, 'mediaDirectionMode'>>
): MediaDirectionMode {
  return config?.mediaDirectionMode === 'style-focused' ? 'style-focused' : 'character-focused';
}

export function isStyleFocusedProject(
  config?: Partial<Pick<ProjectConfig, 'mediaDirectionMode' | 'productionEngine'>>
): boolean {
  return (
    config?.productionEngine !== 'vector-animation' &&
    config?.mediaDirectionMode === 'style-focused'
  );
}

export function computeVisualStyleKey(
  config: Pick<ProjectConfig, 'styleId' | 'characterArtStyle'> & {
    aspectRatio?: ProjectConfig['aspectRatio'];
    mediaDirectionMode?: ProjectConfig['mediaDirectionMode'];
  }
): string {
  if (config.mediaDirectionMode === 'style-focused') {
    return `${config.styleId}:style-focused:${config.aspectRatio || '16:9'}`;
  }
  return `${config.styleId}:${config.characterArtStyle || 'cartoon-3d-pixar'}:${config.aspectRatio || '16:9'}`;
}

export type LanguageSimplicityLevel = 'ultra-simple' | 'everyday-human' | 'storyteller-rich';

export const LANGUAGE_SIMPLICITY_OPTIONS: Array<{
  id: LanguageSimplicityLevel;
  label: string;
  badge: string;
  description: string;
}> = [
  {
    id: 'ultra-simple',
    label: 'Ultra-Simple (Kids & Easy)',
    badge: 'Grade 3–5',
    description: 'Very short sentences (6–10 words), super common words, warm and effortless to follow.',
  },
  {
    id: 'everyday-human',
    label: 'Everyday Human (Default)',
    badge: 'Grade 5–7',
    description: 'Talks like a real friend telling a great story out loud. Plain, relatable words — zero academic jargon.',
  },
  {
    id: 'storyteller-rich',
    label: 'Rich Documentary',
    badge: 'Grade 8–10',
    description: 'Thoughtful YouTube documentary storytelling with vivid phrasing, still natural when read aloud.',
  },
];

/**
 * Shared spoken-English simplicity guardrail injected into ALL AI ideation,
 * scriptwriting, narration, and caption prompts so every LLM (Gemini, Claude,
 * GPT, DeepSeek) writes naturally like a human storyteller instead of an academic essay.
 */
export function buildHumanWritingStyleDirective(
  level: LanguageSimplicityLevel = 'everyday-human'
): string {
  if (level === 'ultra-simple') {
    return `SPOKEN HUMAN LANGUAGE RULE (ULTRA-SIMPLE · GRADE 3–5 — STRICT):
- Write as if telling a warm, fun story out loud to a 9-year-old or a relaxed family audience.
- Keep sentences short (6–10 words average) using ONLY everyday words everyone knows.
- Prefer direct verbs and concrete actions ("stole the food", "ran up the hill", "nobody believed him").
- NEVER use fancy literary, poetic, or academic words (BANNED: meticulously, plundered, doppelganger, erosion, deceit, palpable, unravel, tapestry, realm, delve, beacon, glint, flickering, profound, consequences).
- Sound 100% like a real human talking, NEVER like a textbook or novel.`;
  }
  if (level === 'storyteller-rich') {
    return `SPOKEN HUMAN LANGUAGE RULE (NATURAL DOCUMENTARY · GRADE 8–10):
- Write for spoken YouTube narration (read aloud naturally, not an academic paper).
- Keep sentences punchy and rhythmic (10–16 words average) with clear everyday phrasing.
- Avoid robotic AI clichés and overwrought purple prose (AVOID: meticulously, tapestry, delve, realm, beacon, palpable, unravel, testament, symphony, labyrinth).`;
  }
  return `SPOKEN HUMAN LANGUAGE RULE (EVERYDAY HUMAN · GRADE 5–7 — STRICT):
- Write EXACTLY like a normal, friendly person telling a gripping story out loud to a friend over coffee.
- Short, punchy spoken sentences (8–14 words average). Use contractions ("didn't", "wasn't", "he's", "that's") and plain everyday words.
- Translate fancy concepts into simple human language: say "stole" (NOT "meticulously plundered"), "lost trust" (NOT "erosion of trust"), "lied" or "tricked them" (NOT "deceit"), "scared" (NOT "palpable dread"), "twin" or "copy" (NOT "impossible distorted doppelganger").
- STRICTLY BANNED AI/PHD CLICHÉS: meticulously, plundered, erosion of trust, consequences of deceit, flickering warmth, glint of the setting sun, doppelganger, palpable, unravel, tapestry, labyrinth, realm, delve, beacon, ethereal, profound, testament, enigmatic, intricate, symphony.
- Read every sentence in your head as spoken voiceover: if a regular YouTube viewer wouldn't say it out loud in real life, simplify it immediately!`;
}

/**
 * Auto-compiles sensible story, hook, tone, voice, and lead-character defaults
 * from a new channel's niche, topic, art kit, and format so Step 1 (01. Niche & Story)
 * immediately reflects the new series instead of static boilerplate.
 */
export function deriveStoryDefaultsFromContext(
  overrides?: Partial<ProjectConfig>
): Partial<ProjectConfig> {
  const hay = `${overrides?.channelName || ''} ${overrides?.nicheCategory || ''} ${overrides?.topicPrompt || ''}`.toLowerCase();
  const isVector = overrides?.productionEngine === 'vector-animation';
  const kit = overrides?.vectorArtKit;
  const isExplainer = overrides?.vectorFormat === 'animated-explainer';

  // Fables / Moral Stories / Hadith / Historical / Folklore
  if (/(fable|moral|hadith|parable|folklore|tale|shepherd|wolf|history|historical|wisdom|prophet|ancient|lesson|storytelling)/.test(hay) || (isVector && kit === 'storycraft-editorial')) {
    return {
      channelPromise:
        'Timeless moral tales and historical parables brought to life through warm illustrated character acting and memorable lessons.',
      targetAudience: 'Families, curious learners, and storytelling fans who enjoy timeless fables and character-driven wisdom',
      toneStyle: 'Warm, expressive, storybook narration with clear emotional beats and a resonant moral payoff',
      hookStrategy: 'plot-twist',
      storyStructure: 'three-act',
      narrationFormat: 'single',
      primaryVoice: 'Charon',
      voiceDeliveryStyle: 'Warm, resonant storybook narrator with expressive pacing and dramatic pauses',
      musicMood: 'cozy-pluck',
      recurringCharacterName: overrides?.channelName
        ? `${overrides.channelName.split(/\s+/)[0]} Storyteller`
        : 'Storyteller',
      recurringCharacterTrait:
        'Expressive warm storybook narrator and cast tailored to the episode fable and moral lesson',
      customDirectives:
        'Anchor every act in clear character reactions, expressive facial shifts, and symbolic props that reinforce the moral turn.',
      avoidCliches:
        'Avoid preachy textbook lecturing, modern slang out of era, or static talking-head shots.',
    };
  }

  // Health / Medicine / Science / Educational Explainers
  if (/(medicine|health|deen|body|brain|science|biology|finance|money|economics|how |why |explained|guide|tutorial|productivity)/.test(hay) || (isVector && (isExplainer || kit === 'clean-explainer'))) {
    return {
      channelPromise:
        'Complex everyday questions turned into crystal-clear visual explanations, memorable diagrams, and practical takeaways.',
      targetAudience: 'Curious learners aged 18–45 looking for clear, visual, zero-fluff explanations',
      toneStyle: 'Clear, authoritative, engaging explainer with vivid visual metaphors and crisp cause-and-effect',
      hookStrategy: 'myth-bust',
      storyStructure: 'problem-twist-payoff',
      narrationFormat: 'single',
      primaryVoice: 'Puck',
      voiceDeliveryStyle: 'Crisp, articulate, trustworthy explainer host with energetic emphasis on key insights',
      musicMood: 'minimal-pulse',
      recurringCharacterName: 'Host',
      recurringCharacterTrait:
        'Friendly articulate presenter guiding viewers through clear diagrams, comparisons, and step-by-step insights',
      customDirectives:
        'Lead each key point with an unmistakable visual comparison, process reveal, or cause-and-effect prop before summarizing.',
      avoidCliches:
        'Avoid vague filler intros like "In today\'s video we will talk about" or cluttered text walls.',
    };
  }

  // Gaming / Block World / Challenge / Streamer
  if (/(gaming|game|roblox|minecraft|block|arena|challenge|lobby|speedrun|streamer|level up|esports)/.test(hay) || (isVector && kit === 'block-world-2d')) {
    return {
      channelPromise:
        'High-energy gaming stories, chaotic lobby challenges, and punchy level-up twists built for fast-paced retention.',
      targetAudience: 'Gen-Z & young adult gaming fans who love punchy skits, challenges, and plot-twist stories',
      toneStyle: 'Fast-paced, energetic, witty gaming commentary with snappy comedic beats and hype payoffs',
      hookStrategy: 'countdown-stakes',
      storyStructure: 'survival-rules',
      narrationFormat: 'single',
      primaryVoice: 'Fenrir',
      voiceDeliveryStyle: 'Energetic, punchy creator voice with upbeat comedic timing and high-stakes excitement',
      musicMood: 'retro-synth',
      recurringCharacterName: 'Rookie',
      recurringCharacterTrait:
        'Overconfident gamer protagonist who jumps headfirst into chaotic challenges and learns the hard way',
      customDirectives:
        'Keep pacing brisk with quick reaction beats, score/level-up payoffs, and crisp visual gags every 2–3 seconds.',
      avoidCliches:
        'Avoid slow lore dumps, dead pauses, or repetitive generic intros.',
    };
  }

  // Surreal / Meme / Absurd Comedy / Everyday Skits / Stickman
  if (/(meme|comedy|skit|funny|relatable|school|office|roommate|toast|capybara|stickman|pov|daily|weird)/.test(hay) || (isVector && (kit === 'everyday-cartoon' || kit === 'minimal-stick' || kit === 'surreal-mascot'))) {
    return {
      channelPromise:
        'Relatable everyday chaos and absurd comedic escalations delivered with punchy reactions and sharp twist endings.',
      targetAudience: '16–35 YouTube & Shorts viewers who love relatable comedy skits, sharp banter, and unexpected punchlines',
      toneStyle: 'Snappy, relatable, comedic storytelling with deadpan escalation and expressive reactions',
      hookStrategy: 'relatable-confession',
      storyStructure: 'problem-twist-payoff',
      narrationFormat: 'dual',
      primaryVoice: 'Puck',
      secondaryVoice: 'Kore',
      voiceDeliveryStyle: 'Expressive, snappy comedic delivery with playful banter and sharp punchline timing',
      musicMood: 'cozy-pluck',
      recurringCharacterName: 'Alex',
      recurringCharacterTrait:
        'Relatable everyday protagonist whose simple plans spiral hilariously out of control',
      customDirectives:
        'Build escalating comedic reactions, use snappy reaction bursts on punchlines, and land a surprise callback at the end.',
      avoidCliches:
        'Avoid explaining the joke, long slow setups, or flat emotionless delivery.',
    };
  }

  // Mystery / Crime / Horror / Dark True Stories
  if (/(mystery|crime|dark|horror|survival|thriller|secret|conspiracy|unsolved|scary|heist)/.test(hay)) {
    return {
      channelPromise:
        'Gripping real-world mysteries and high-stakes survival breakdowns told with cinematic suspense and razor-sharp pacing.',
      targetAudience: '18–45 fans of true-story mysteries, thrillers, and suspenseful documentary breakdowns',
      toneStyle: 'Suspenseful, gripping, investigative storytelling with measured tension and dramatic reveals',
      hookStrategy: 'visual-contradiction',
      storyStructure: 'three-act',
      narrationFormat: 'single',
      primaryVoice: 'Charon',
      voiceDeliveryStyle: 'Deep, gripping documentary storyteller with controlled suspense and crisp emphasis',
      musicMood: 'dark-tension',
      recurringCharacterName: 'Investigator',
      recurringCharacterTrait:
        'Sharp-eyed narrator uncovering hidden clues and turning points across high-stakes events',
      customDirectives:
        'Open immediately in the tension peak, withhold the key reveal until Act 3, and use strong visual contrast.',
      avoidCliches:
        'Avoid cheap clickbait filler or repeating the same mystery question without advancing clues.',
    };
  }

  return {};
}

export function createDefaultConfig(overrides?: Partial<ProjectConfig>): ProjectConfig {
  const productionEngine = overrides?.productionEngine === 'vector-animation' ? 'vector-animation' : 'generated-media';
  const vectorFormat = overrides?.vectorFormat ?? 'animated-character-story';
  const vectorArtKitSpec = getVectorArtKitById(
    overrides?.vectorArtKit ?? (vectorFormat === 'animated-explainer' ? 'clean-explainer' : 'storycraft-editorial')
  );
  const vectorMotionPersonality =
    overrides?.vectorMotionPersonality ?? vectorArtKitSpec.motionPersonality;

  const style = getStyleById(overrides?.styleId ?? (productionEngine === 'vector-animation' ? 'B2' : 'B1'));
  const targetDurationSec = overrides?.targetDurationSec ?? 60;
  const productionMode = overrides?.productionMode ?? 'animated-visual-essay';
  const pacing = overrides?.pacing ?? 'balanced';
  const budgetTier = overrides?.budgetTier ?? 'balanced';
  const coverage = planCoverageForProject({
    targetDurationSec,
    productionMode,
    pacing,
    budgetTier,
  });

  // Auto-compile smart context-aware defaults from the new channel/topic/art kit!
  const smartDefaults = deriveStoryDefaultsFromContext({
    ...overrides,
    productionEngine,
    vectorFormat,
    vectorArtKit: vectorArtKitSpec.id,
  });

  return {
    productionEngine,
    ...(productionEngine === 'vector-animation'
      ? {
          vectorFormat,
          vectorArtKit: vectorArtKitSpec.id,
          vectorMotionPersonality,
        }
      : {}),
    channelName: 'Everyday Brain Glitches',
    channelPromise:
      'We break down relatable everyday curiosities and escalating what-if scenarios through sharp visual cause-and-effect and dry humor.',
    nicheCategory: 'Psychology & Comedy',
    topicPrompt: '',
    sourceNotes: '',
    targetAudience: '18–35 curious YouTube viewers who love smart, dry animated explainers',
    toneStyle: 'Dry, witty, conversational with sharp visual metaphors',
    languageSimplicity: 'everyday-human',
    hookStrategy: 'curiosity-gap',
    storyStructure: 'deadpan-essay',
    productionMode,
    budgetTier,
    contentFormat: coverage.contentFormat,
    autoCoveragePlanning: true,
    pacing,
    targetDurationSec,
    sceneCount: overrides?.sceneCount ?? coverage.recommendedSceneCount,
    customDirectives: 'Keep visual metaphors clever and instantly readable; end with a sharp memorable callback.',
    avoidCliches: 'Avoid generic rocket ships, glowing brains, or robotic filler like "In this video we will explore".',

    engineMode: productionEngine === 'vector-animation' ? 'mode-b' : style.mode,
    styleId: style.id,
    characterArtStyle:
      productionEngine === 'vector-animation'
        ? 'cartoon-2d-flat'
        : (style.defaultCharacterArtStyle ?? 'cartoon-3d-pixar'),
    aspectRatio: '16:9',
    fps: productionEngine === 'vector-animation' ? 30 : 24,
    resolution: '720p',
    backgroundTexture: productionEngine === 'vector-animation' ? 'clean-matte' : style.defaultTexture,
    lineWeight: style.defaultLineWeight,
    palette:
      productionEngine === 'vector-animation'
        ? { ...vectorArtKitSpec.palette }
        : { ...style.palette },

    directorModel: 'gemini-4-hydrogen',
    assetVisualMode: productionEngine === 'vector-animation' ? 'vector-svg' : 'premium-ai-image',
    imageModel: 'gemini-3.1-flash-lite-image',
    imageQuality: '1K',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    thinkingDepth: 'medium',

    language: 'English',
    narrationFormat: 'single',
    primaryVoice: style.defaultVoice,
    secondaryVoice: 'Kore',
    primarySpeakerName: 'Narrator',
    secondarySpeakerName: 'Sidekick',
    voiceDeliveryStyle: 'Crisp, engaging YouTube storyteller with natural comic timing',
    vocalCueDensity: 'clean',
    interScenePauseSec: 0.3,

    captionMode: style.defaultCaptionMode,
    captionFont: style.defaultCaptionFont,
    captionSize: 'md',
    captionPosition: 'bottom',
    captionOutlineEnabled: true,
    highlightKeywords: true,
    musicMood: style.defaultMusicMood,
    musicVolume: 0.14,
    sfxVolume: 0.7,
    defaultTransition: 'cut',
    kineticCaptions: true,
    vfxOverlay: 'auto',
    vfxIntensity: 0.55,
    showPropPopIns: true,
    beatPunchEnabled: true,
    sfxImpactShake: true,

    enforceSampleGate: true,
    sampleGateSeconds: 20,
    autoGeneratePublishingKit: true,
    recurringCharacterName: 'Chip',
    recurringCharacterTrait: 'Expressive curious protagonist in a cozy layered jacket with a tiny amber scarf and skeptical eyebrows',

    ...smartDefaults,
    ...overrides,
  };
}

export const CAMERA_MOTION_OPTIONS: Array<{ id: CameraMotion; label: string; desc: string }> = [
  { id: 'zoom-in', label: 'Continuous Push In', desc: 'Smooth full-duration zoom into focal subject' },
  { id: 'zoom-out', label: 'Continuous Pull Out', desc: 'Revealing pullback across full shot duration' },
  { id: 'pan-left', label: 'Sweep Pan Left', desc: 'Horizontal glide across the frame' },
  { id: 'pan-right', label: 'Sweep Pan Right', desc: 'Horizontal glide right across the frame' },
  { id: 'drift-ken-burns', label: 'Cinematic Drift', desc: 'Diagonal floating push + gentle horizontal drift' },
  { id: 'dolly-push', label: 'Dramatic Dolly Push', desc: 'Energetic zoom with subtle cinematic tilt' },
  { id: 'handheld-breathe', label: 'Handheld Breathe', desc: 'Organic living camera float so frame never feels dead' },
  { id: 'whip-zoom', label: 'Whip Punch-In', desc: 'Fast snappy opening zoom settling into smooth drift' },
  { id: 'shake', label: 'Impact Shake', desc: 'Punchy camera rattle settling into handheld tension' },
  { id: 'static', label: 'Static Lock', desc: 'Locked tripod framing (no camera drift)' },
];

export const TRANSITION_OPTIONS: Array<{ id: SceneTransition; label: string }> = [
  { id: 'cut', label: 'Hard Cut' },
  { id: 'fade', label: 'Smooth Fade In' },
  { id: 'flash', label: 'Impact Flash' },
  { id: 'dip-black', label: 'Dip to Black' },
  { id: 'whip-pan', label: 'Whip Pan Slide' },
  { id: 'zoom-burst', label: 'Zoom Burst Punch' },
];

export const VFX_OVERLAY_OPTIONS: Array<{ id: VfxOverlayStyle; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto (Match Style)', hint: 'Picks atmosphere from your style & texture' },
  { id: 'dust-motes', label: 'Floating Dust & Bokeh', hint: 'Warm drifting particles for 3D & cozy worlds' },
  { id: 'sparks-embers', label: 'Glowing Embers', hint: 'Rising warm sparks for drama & mythology' },
  { id: 'rain-streaks', label: 'Moody Rain Streaks', hint: 'Slanted rainfall for noir & survival suspense' },
  { id: 'crt-scanlines', label: 'Retro CRT Scanlines', hint: 'Subtle VHS/CRT lines + phosphor flicker' },
  { id: 'film-grain', label: 'Cinema Film Grain', hint: 'Organic moving texture + subtle vignette' },
  { id: 'vignette-pulse', label: 'Tension Vignette Pulse', hint: 'Breathing dark edges synced to pace' },
  { id: 'comic-speedlines', label: 'Action Speedlines', hint: 'Radial manga/cartoon energy lines at edges' },
  { id: 'none', label: 'Clean (No VFX)', hint: 'Pure artwork without atmospheric overlays' },
];

export function resolveEffectiveVfx(
  config: ProjectConfig,
  scene?: Partial<
    Pick<
      StoryScene,
      'vfxOverride' | 'visualDescription' | 'narration' | 'title' | 'shotFunction' | 'sfxCue' | 'stageStyle' | 'index'
    >
  >
): Exclude<VfxOverlayStyle, 'auto'> {
  // 1. Explicit per-scene override always wins!
  if (scene?.vfxOverride && scene.vfxOverride !== 'auto') {
    return scene.vfxOverride;
  }
  // 2. Explicit project-wide override (if not 'auto') applies when scene has no override
  if (config.vfxOverlay && config.vfxOverlay !== 'auto') {
    return config.vfxOverlay;
  }

  // 3. AI Context-Aware Per-Scene Auto VFX: varies cleanly scene-by-scene based on action, cue, and text!
  if (scene) {
    const text = `${scene.title || ''} ${scene.visualDescription || ''} ${scene.narration || ''}`.toLowerCase();

    // Strong environmental & action keyword cues
    if (/\b(rain|storm|downpour|thunder|wet|umbrella|midnight street|drizzle)\b/.test(text)) {
      return 'rain-streaks';
    }
    if (/\b(fire|flame|ember|lava|explode|explosion|battle|war|burn|torch|spark|volcano|forge|glory|triumph)\b/.test(text)) {
      return 'sparks-embers';
    }
    if (
      scene.sfxCue === 'glitch' ||
      /\b(glitch|hack|screen|computer|terminal|cyber|crt|tv|broadcast|static|monitor|code|matrix|signal|digital)\b/.test(text)
    ) {
      return 'crt-scanlines';
    }
    if (
      scene.sfxCue === 'whoosh' ||
      scene.shotFunction === 'action' ||
      /\b(rush|sprint|chase|zoom|explode|fast|sudden|shock|punch|speed|race|dash|impact)\b/.test(text)
    ) {
      return 'comic-speedlines';
    }
    if (
      scene.sfxCue === 'tension-hit' ||
      scene.sfxCue === 'thud' ||
      scene.shotFunction === 'scale-reveal' ||
      scene.shotFunction === 'reaction' ||
      /\b(secret|mystery|shadow|dark|whisper|fear|danger|trap|suspense|realize|twist|hidden|horror)\b/.test(text)
    ) {
      return 'vignette-pulse';
    }
    if (
      scene.shotFunction === 'payoff' ||
      scene.sfxCue === 'chime' ||
      /\b(gold|light|glow|magic|sunbeam|dream|peace|dust|warm|wonder|ancient|temple|library)\b/.test(text)
    ) {
      return 'dust-motes';
    }
    if (
      scene.shotFunction === 'establishing' ||
      scene.stageStyle === 'lateral-story-scroll' ||
      /\b(history|century|empire|memory|flashback|vintage|archive|past|story|rome|ancient)\b/.test(text)
    ) {
      return 'film-grain';
    }

    // Rotate subtle scene-matched textures across adjacent shots so scenes don't feel identical
    const idx = typeof scene.index === 'number' ? scene.index : 0;
    const styleBasePool: Array<Exclude<VfxOverlayStyle, 'auto' | 'none'>> =
      config.styleId === 'B3' || config.styleId === 'B7' || config.styleId === 'E4'
        ? ['crt-scanlines', 'vignette-pulse', 'sparks-embers']
        : config.styleId === 'B4' || config.backgroundTexture === 'noir-vignette'
          ? ['rain-streaks', 'vignette-pulse', 'film-grain']
          : config.styleId === 'B8' || config.styleId === 'A3'
            ? ['sparks-embers', 'dust-motes', 'vignette-pulse']
            : config.styleId === 'B6' ||
                config.styleId === 'E5' ||
                config.characterArtStyle === 'anime-webtoon-2d' ||
                config.characterArtStyle === 'halftone-comic'
              ? ['comic-speedlines', 'sparks-embers', 'vignette-pulse']
              : config.styleId === 'E2' || config.characterArtStyle === 'urban-crime-comic'
                ? ['film-grain', 'vignette-pulse', 'sparks-embers']
                : config.styleId === 'E1' || config.styleId === 'E3' || config.styleId === 'E6'
                  ? ['dust-motes', 'sparks-embers', 'vignette-pulse']
                  : ['dust-motes', 'film-grain', 'vignette-pulse'];
    return styleBasePool[Math.abs(idx) % styleBasePool.length];
  }

  // Fallback when no scene object is provided
  if (
    config.backgroundTexture === 'crt-scanlines' ||
    config.styleId === 'B3' ||
    config.styleId === 'B7' ||
    config.styleId === 'E4'
  ) {
    return 'crt-scanlines';
  }
  if (config.backgroundTexture === 'noir-vignette' || config.styleId === 'B4') {
    return 'rain-streaks';
  }
  if (config.styleId === 'B8' || config.styleId === 'A3') {
    return 'sparks-embers';
  }
  if (
    config.styleId === 'B6' ||
    config.styleId === 'E5' ||
    config.characterArtStyle === 'anime-webtoon-2d' ||
    config.characterArtStyle === 'retro-90s-2d' ||
    config.characterArtStyle === 'halftone-comic'
  ) {
    return 'comic-speedlines';
  }
  if (config.styleId === 'E2' || config.characterArtStyle === 'urban-crime-comic') {
    return 'film-grain';
  }
  if (
    config.styleId === 'E1' ||
    config.styleId === 'E3' ||
    config.styleId === 'E6' ||
    config.characterArtStyle === 'cartoon-3d-pixar' ||
    config.characterArtStyle === 'claymation-3d' ||
    config.characterArtStyle === 'storybook-2d' ||
    config.characterArtStyle === 'semireal-3d' ||
    config.characterArtStyle === 'block-avatar' ||
    config.characterArtStyle === 'voxel-character' ||
    config.characterArtStyle === 'miniature-diorama' ||
    config.characterArtStyle === 'neon-cel-shaded-hero'
  ) {
    return 'dust-motes';
  }
  return 'film-grain';
}

export function estimateEpisodeCost(
  config: ProjectConfig,
  scenes?: StoryScene[]
): {
  scriptCost: number;
  storyboardCost: number;
  selectiveVideoCost: number;
  selectiveVideoSec: number;
  audioCost: number;
  retryAllowanceUsd: number;
  renderCost: number;
  totalUsd: number;
} {
  const words = Math.round((config.targetDurationSec / 60) * 150);
  const scriptCost = config.directorModel === 'gemini-4-hydrogen' ? 0.015 : 0.005;
  const effectiveShots = scenes && scenes.length > 0 ? scenes.length : config.sceneCount;

  const isVector = config.productionEngine === 'vector-animation';

  const perImageUsd = isVector
    ? 0
    : config.assetVisualMode === 'premium-ai-image'
      ? config.imageModel === 'gemini-nano-banana-2.1'
        ? 0.045
        : 0.0336
      : config.directorModel === 'gemini-4-hydrogen'
        ? 0.008
        : 0.003;
  const storyboardCost = Number((effectiveShots * perImageUsd).toFixed(4));

  // Selective AI video cost: zero for Vector & Character Animation (deterministic SVG motion!)
  let selectiveVideoSec = 0;
  if (!isVector) {
    if (scenes && scenes.length > 0) {
      for (const s of scenes) {
        if (s.videoUrl || s.recommendAiVideo) {
          selectiveVideoSec += Math.min(6, Math.max(3, Math.round(s.audioDurationSec ?? s.durationSec ?? 4)));
        }
      }
    } else {
      const plan = planCoverageForProject({
        targetDurationSec: config.targetDurationSec,
        productionMode: config.productionMode,
        pacing: config.pacing,
        budgetTier: config.budgetTier,
      });
      selectiveVideoSec = plan.recommendedAiVideoSec;
    }
  }
  const selectiveVideoCost = Number((selectiveVideoSec * 0.07).toFixed(3));

  const audioCost = Number(
    ((words / 1000) * (config.ttsModel === 'gemini-3.8-flash-tts' ? 0.06 : 0.025)).toFixed(4)
  );
  const baseSubTotal = scriptCost + storyboardCost + selectiveVideoCost + audioCost;
  const retryAllowanceUsd = Number((baseSubTotal * 0.15).toFixed(3));
  const renderCost = 0; // Local server FFmpeg + sharp rasterization
  const totalUsd = Number((baseSubTotal + retryAllowanceUsd + renderCost).toFixed(2));
  return {
    scriptCost,
    storyboardCost,
    selectiveVideoCost,
    selectiveVideoSec,
    audioCost,
    retryAllowanceUsd,
    renderCost,
    totalUsd,
  };
}

export const SHARED_PRESET_INSTRUCTIONS = [
  'Preserve the supplied character identity, age, facial landmarks, body proportions, clothing, and recurring props across shots. Do not infer identity or gender from a style label, and never copy example preview thumbnails (person, black cat, book, glowing case, sunset, display base, borders, grid, or UI labels) unless requested by the scene brief.',
  'Apply one coherent rendering system to characters, backgrounds, props, shadows, and effects. Keep color relationships, edge treatment, texture scale, and lighting consistent. Maintain readable silhouettes, clear hand-object interaction, and an unmistakable story focal point.',
  'Treat Roblox-inspired as modular block-avatar construction and GTA-inspired as the illustrated loading-screen comic aesthetic rather than realistic gameplay. No existing copyrighted protagonist, logo, or game interface is required.',
  'Visual style does not determine plot, factual accuracy, location, or historical period; take those strictly from the scene brief.',
  'Do not render titles, captions, UI overlays, speech bubbles, reference-sheet borders, or watermarks inside generated artwork; exact text is composed by the application.',
].join(' ');

export interface ResolvedVisualDirection {
  style: StyleDefinition;
  artPreset: CharacterArtStylePreset;
  styleFocused: boolean;
  resolvedVisualDirection: string;
  globalRendering: string;
  characterDesignModifiers: string;
  avoidConstraints: string;
  animationMotionGuidance: string;
  combinationNote: string;
  promptBlock: string;
}

function mergeAvoidConstraints(
  style: StyleDefinition,
  artPreset: CharacterArtStylePreset,
  isPixelGlobal: boolean,
  isVoxelGlobal: boolean
): string {
  const splitItems = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim().replace(/\.$/, ''))
      .filter(Boolean);

  const styleItems = splitItems(style.avoid).filter((item) => {
    const lower = item.toLowerCase();
    // Filter out surface-contradicting negative rules when a 3D, pixel, or voxel global renderer overrides them
    if (artPreset.dimension === '3D' && !isPixelGlobal && !isVoxelGlobal) {
      if (lower.includes('3d') || lower.includes('flat 2d') || lower.includes('vector')) return false;
    }
    if (isPixelGlobal && lower.includes('pixel')) return false;
    if (isVoxelGlobal && lower.includes('voxel')) return false;
    return true;
  });

  const artItems = isPixelGlobal
    ? splitItems(artPreset.avoid).filter((item) => {
        const lower = item.toLowerCase();
        return !lower.includes('sketchy') && !lower.includes('vector') && !lower.includes('pixel');
      })
    : isVoxelGlobal
      ? splitItems(artPreset.avoid).filter((item) => {
          const lower = item.toLowerCase();
          return !lower.includes('voxel') && !lower.includes('block') && !lower.includes('3d');
        })
      : splitItems(artPreset.avoid);

  const seen = new Set<string>();
  const merged: string[] = [];
  for (const item of [...styleItems, ...artItems]) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged.join(', ') + '.';
}

/**
 * Resolves overlap between a visual direction preset (A1-E6) and a character/scene
 * rendering preset before sending prompts to Director, Image, or Video AI models.
 * When `directionMode === 'style-focused'`, the selected Visual Style (A1-E6) owns
 * 100% of world staging, environments, lighting, props, and story-generated characters
 * with ZERO cross-contamination from any separate Character Art Style preset.
 */
export function resolveVisualAndCharacterDirection(
  styleId: StyleId,
  artStyle: CharacterArtStyle = 'cartoon-3d-pixar',
  directionMode: MediaDirectionMode = 'character-focused'
): ResolvedVisualDirection {
  const style = getStyleById(styleId);
  const artPreset = getCharacterArtStyleById(artStyle);

  if (directionMode === 'style-focused') {
    const globalRendering = `${style.aiReferenceText} ${style.visualTreatment}`;
    const resolvedVisualDirection = `STYLE-FOCUSED WORLD & ART DIRECTION (${style.code} · ${style.name}): ${style.aiReferenceText} Surface & palette treatment: ${style.visualTreatment}. Keep background environments, architecture, lighting, atmosphere, props, and any story-driven characters 100% native to this exact visual style.`;
    const avoidConstraints = `${style.avoid.replace(/\.$/, '')}, unrelated cartoon/gothic/stickman/3D character style overrides that break ${style.name}'s native medium.`;
    const animationMotionGuidance = `Smooth, atmospheric motion native to ${style.name} (${style.code}) — preserve surface brushwork, lighting, texture placement, and consistent world geometry across every camera move.`;
    const combinationNote = `Style-Focused Mode (${style.code} ${style.name} ONLY): The chosen Visual Style is the sole global renderer for every background, environment, prop, and story-derived character — zero cross-contamination from external character presets.`;
    const promptBlock = [
      `RESOLVED VISUAL DIRECTION (${style.code} · ${style.name} — STYLE-FOCUSED):`,
      resolvedVisualDirection,
      `GLOBAL RENDERING (${style.code} · ${style.name}):`,
      globalRendering,
      `COMBINATION RESOLUTION: ${combinationNote}`,
      `AVOID: ${avoidConstraints}`,
      `SHARED CONTINUITY & QUALITY: ${SHARED_PRESET_INSTRUCTIONS}`,
    ].join('\n');

    return {
      style,
      artPreset,
      styleFocused: true,
      resolvedVisualDirection,
      globalRendering,
      characterDesignModifiers: '',
      avoidConstraints,
      animationMotionGuidance,
      combinationNote,
      promptBlock,
    };
  }

  // Special case 1: Pixel Theater (B7) combined with a 2D design-modifier character preset
  // translates those design traits into crisp pixel clusters rather than injecting ink/vector surfaces.
  const isPixelWithTransferableDesign =
    style.id === 'B7' &&
    artPreset.dimension === '2D' &&
    Boolean(artPreset.transferableDesignTraits);

  // Special case 2: Voxel Adventure (E3) combined with a non-voxel character preset
  // translates character traits into coherent cubic voxels rather than pasting flat ink or smooth plastic limbs over voxel worlds.
  const isVoxelWithTransferableDesign =
    style.id === 'E3' &&
    artPreset.id !== 'voxel-character' &&
    Boolean(artPreset.transferableDesignTraits);

  // Natural pairing: e.g. B1 + classic-stickman, or any expansion style paired with its native defaultCharacterArtStyle (E1-E6)
  const isNaturalPairing =
    (style.id === 'B1' && artPreset.id === 'classic-stickman') ||
    (Boolean(style.defaultCharacterArtStyle) && style.defaultCharacterArtStyle === artPreset.id);

  let resolvedVisualDirection: string;
  let globalRendering: string;
  let characterDesignModifiers = '';
  let combinationNote: string;
  let animationMotionGuidance = artPreset.animationMotionCue;

  if (isPixelWithTransferableDesign) {
    resolvedVisualDirection = `Pixel Theater (${style.code}) staged sprite performance with strong silhouettes, controlled color ramps, and theatrical framing.`;
    globalRendering = `${style.aiReferenceText} ${style.visualTreatment}`;
    characterDesignModifiers = `Design the character with ${artPreset.transferableDesignTraits}, translated cleanly into readable square pixel clusters. Do NOT add sketchy ink crosshatching or smooth antialiased vector edges.`;
    combinationNote = `Resolved combination (${style.code} ${style.name} + ${artPreset.label}): Pixel Theater owns the global pixel-grid renderer; ${artPreset.label} supplies transferable character silhouette and proportion traits translated into pixel art.`;
    animationMotionGuidance =
      'Stepped sprite-based pixel-art motion with crisp pixel clusters, consistent pixel grid size, and deliberate retro game timing.';
  } else if (isVoxelWithTransferableDesign) {
    resolvedVisualDirection = `Voxel Adventure (${style.code}) sunlit cubic voxel world with clear architectural blocks, stepped silhouettes, and crisp sunlight-and-shadow geometry.`;
    globalRendering = `${style.aiReferenceText} ${style.visualTreatment}`;
    characterDesignModifiers = `Design the character with ${artPreset.transferableDesignTraits}, translated cleanly into coherent small cubic voxels with stepped silhouettes. Do NOT paste flat 2D ink lines, smooth plastic block limbs, or hyper-detailed realistic textures over the voxel scene.`;
    combinationNote = `Resolved combination (${style.code} ${style.name} + ${artPreset.label}): Voxel Adventure owns the unified cubic-voxel renderer; ${artPreset.label} supplies transferable silhouette, costume, and proportion traits translated into coherent voxel geometry.`;
    animationMotionGuidance =
      'Crisp, lively voxel game motion with stable stepped cubic geometry, readable silhouettes, and clean adventure timing.';
  } else if (isNaturalPairing) {
    resolvedVisualDirection = `${style.aiReferenceText} ${style.visualTreatment}`;
    globalRendering = `${artPreset.aiReferenceText} ${artPreset.visualTreatment}`;
    combinationNote = `Natural pairing (${style.code} ${style.name} + ${artPreset.label}): unified world staging and native ${artPreset.label} rendering with zero surface conflict.`;
  } else if (style.id === 'E6') {
    resolvedVisualDirection = `Isometric Miniature World (${style.code}) elevated 3/4 isometric diorama staging with clean modular craft scale, soft tabletop depth of field, and clear spatial storytelling, rendered coherently in ${artPreset.label}.`;
    globalRendering = `${artPreset.aiReferenceText} ${artPreset.visualTreatment}`;
    combinationNote = `Isometric diorama direction (${style.code} ${style.name}) unified with ${artPreset.label} global rendering; elevated 3/4 isometric camera framing and miniature craft scale apply across characters, props, and environment.`;
  } else if (style.combinationCategory === 'rendering-defining') {
    resolvedVisualDirection = `Reinterpret ${style.name} (${style.code}) through ${artPreset.label}: carry over ${style.name}'s compatible mood, composition, staging rhythm, and storytelling focus (${style.description}) without imposing conflicting surface textures.`;
    globalRendering = `${artPreset.aiReferenceText} ${artPreset.visualTreatment}`;
    combinationNote = `Explicit reinterpretation (${style.code} ${style.name} rendered in ${artPreset.label}): ${artPreset.label} is the single global rendering system for characters, scenery, props, shadows, and effects; ${style.name} guides composition, staging, and storytelling tone. (${style.combinationRule})`;
    if (style.id === 'A7') {
      characterDesignModifiers =
        'Optionally carry over elastic theatrical posing and expressive silhouette energy adapted cleanly into the global renderer.';
      animationMotionGuidance = `${artPreset.animationMotionCue} Infuse bouncy theatrical timing and lively silhouette poses where compatible.`;
    }
  } else if (style.id === 'A1') {
    resolvedVisualDirection = `${style.aiReferenceText} Preserve a strict monochrome black-and-white grayscale value structure with strong silhouette contrast and subtle vintage staging, rendered natively in ${artPreset.label}.`;
    globalRendering = `${artPreset.aiReferenceText} ${artPreset.visualTreatment}`;
    combinationNote = `Monochrome direction (${style.code} ${style.name}) unified with ${artPreset.label} global rendering.`;
  } else if (style.combinationCategory === 'rendering-associated') {
    resolvedVisualDirection = `Carry over ${style.name} (${style.code})'s artistic mood, selective focus, dramatic staging, and palette energy (${style.description}) without duplicating incompatible surface brush/pencil rules over the global renderer.`;
    globalRendering = `${artPreset.aiReferenceText} ${artPreset.visualTreatment}`;
    combinationNote = `Resolved combination (${style.code} ${style.name} + ${artPreset.label}): ${artPreset.label} owns the unified surface rendering; ${style.name} supplies staging, palette energy, and visual hierarchy.`;
  } else {
    // direction-first, format-first, theme-first
    resolvedVisualDirection = `${style.aiReferenceText} Staging & palette cues: ${style.visualTreatment}`;
    globalRendering = `${artPreset.aiReferenceText} ${artPreset.visualTreatment}`;
    combinationNote = `Resolved combination (${style.code} ${style.name} + ${artPreset.label}): ${style.name} drives mood, palette, staging, and world/format cues while ${artPreset.label} renders every character, prop, shadow, and environment coherently.`;
  }

  const avoidConstraints = mergeAvoidConstraints(
    style,
    artPreset,
    isPixelWithTransferableDesign,
    isVoxelWithTransferableDesign
  );

  const globalRendererTitle = isPixelWithTransferableDesign
    ? 'Pixel Theater Unified Grid'
    : isVoxelWithTransferableDesign
      ? 'Voxel Adventure Unified Cubic Grid'
      : artPreset.label;

  const promptBlock = [
    `RESOLVED VISUAL DIRECTION (${style.code} · ${style.name}):`,
    resolvedVisualDirection,
    `GLOBAL RENDERING (${globalRendererTitle}):`,
    globalRendering,
    characterDesignModifiers ? `CHARACTER DESIGN MODIFIERS:\n${characterDesignModifiers}` : '',
    `COMBINATION RESOLUTION: ${combinationNote}`,
    `AVOID: ${avoidConstraints}`,
    `SHARED CONTINUITY & QUALITY: ${SHARED_PRESET_INSTRUCTIONS}`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    style,
    artPreset,
    styleFocused: false,
    resolvedVisualDirection,
    globalRendering,
    characterDesignModifiers,
    avoidConstraints,
    animationMotionGuidance,
    combinationNote,
    promptBlock,
  };
}

export interface OpenRouterVideoModelSpec {
  id: string;
  label: string;
  shortLabel: string;
  badge: string;
  defaultResolution: string;
  supportedDurations: number[];
  supportsFirstFrame: boolean;
  supportsGenerateAudioParam: boolean;
  estCostPerSec: number;
  notes: string;
}

export const OPENROUTER_VIDEO_MODELS: OpenRouterVideoModelSpec[] = [
  {
    id: 'x-ai/grok-imagine-video-1.5-lite',
    label: 'Grok Imagine Video 1.5 Lite (Default · Fast)',
    shortLabel: 'Grok 1.5 Lite',
    badge: 'Default · $0.03/s',
    defaultResolution: '720p',
    supportedDurations: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    supportsFirstFrame: true,
    supportsGenerateAudioParam: true,
    estCostPerSec: 0.03,
    notes: 'Fast, low-cost image-to-video & text-to-video (1–15s @ 720p).',
  },
  {
    id: 'heygen/heygen-video-1',
    label: 'HeyGen Video 1 (Expressive Character Motion)',
    shortLabel: 'HeyGen Video 1',
    badge: '$0.036/s · 768p',
    defaultResolution: '768p',
    supportedDurations: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    supportsFirstFrame: true,
    supportsGenerateAudioParam: false,
    estCostPerSec: 0.036,
    notes: 'General-purpose character & scene video generation (5–30s @ 768p).',
  },
  {
    id: 'google/gemini-omni-1.2-flash',
    label: 'Google Gemini Omni 1.2 Flash (Multimodal)',
    shortLabel: 'Gemini Omni 1.2',
    badge: '$0.07/s · 720p',
    defaultResolution: '720p',
    supportedDurations: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    supportsFirstFrame: true,
    supportsGenerateAudioParam: true,
    estCostPerSec: 0.07,
    notes: 'Google native multimodal video animation & editing (3–15s @ 720p).',
  },
  {
    id: 'google/veo-3.1-lite',
    label: 'Google Veo 3.1 Lite (Cinematic 4/6/8s)',
    shortLabel: 'Veo 3.1 Lite',
    badge: '$0.03/s · 720p',
    defaultResolution: '720p',
    supportedDurations: [4, 6, 8],
    supportsFirstFrame: true,
    supportsGenerateAudioParam: true,
    estCostPerSec: 0.03,
    notes: 'High-volume cinematic Veo clips in 4s, 6s, or 8s durations.',
  },
];

export const OPENROUTER_SPEECH_MODELS: Array<{ id: string; label: string }> = [
  { id: 'heygen/heygen-voice-1-turbo', label: 'HeyGen Voice 1 Turbo (Default · Low Latency)' },
  { id: 'heygen/heygen-voice-1', label: 'HeyGen Voice 1 (Full Quality)' },
  { id: 'google/gemini-3.8-flash-lite-tts', label: 'Google Gemini 3.8 Flash Lite TTS (via OpenRouter)' },
  { id: 'elevenlabs/eleven-v3', label: 'ElevenLabs v3 (via OpenRouter)' },
];

export const HEYGEN_DEFAULT_VOICES: string[] = [
  'nadine',
  'tabitha',
  'bram',
  'gareth',
  'noelle',
  'meredith',
  'sabrina',
  'lucian',
  'weston',
  'vincent',
];

export const HEYGEN_VOICE_PRESETS: Array<{
  id: string;
  label: string;
  vibe: string;
  bestFor: string;
}> = [
  { id: 'nadine', label: 'Nadine', vibe: 'Clear, warm & articulate female narrator', bestFor: 'Visual essays, psychology & clean explainers' },
  { id: 'gareth', label: 'Gareth', vibe: 'Deep, grounded & authoritative male voice', bestFor: 'History, mythology & documentary storytelling' },
  { id: 'bram', label: 'Bram', vibe: 'Bright, nimble & conversational male host', bestFor: 'Comedy explainers, fast Shorts & tech commentary' },
  { id: 'vincent', label: 'Vincent', vibe: 'Dramatic, intense & suspenseful male tone', bestFor: 'Survival thrillers, mysteries & high-stakes hooks' },
  { id: 'lucian', label: 'Lucian', vibe: 'Modern, smooth & analytical male narrator', bestFor: 'Creator essays, science & daily breakdowns' },
  { id: 'weston', label: 'Weston', vibe: 'Warm, cinematic storyteller male voice', bestFor: 'Long-form narratives, lore & cozy adventures' },
  { id: 'noelle', label: 'Noelle', vibe: 'Expressive, lively & engaging female host', bestFor: 'High-energy Shorts, hooks & playful stories' },
  { id: 'sabrina', label: 'Sabrina', vibe: 'Crisp, polished & confident female tone', bestFor: 'Tech reviews, business & structured explainers' },
  { id: 'tabitha', label: 'Tabitha', vibe: 'Friendly, cozy & relatable female voice', bestFor: 'Storybooks, wellness & everyday scenarios' },
  { id: 'meredith', label: 'Meredith', vibe: 'Poised, calm & documentary female narrator', bestFor: 'Deep dives, historical mysteries & biographies' },
];

export const HEYGEN_STYLE_TAGS: Array<{ id: string; label: string }> = [
  { id: '', label: 'Natural / Default' },
  { id: 'cheerful', label: '[cheerful] Upbeat & Energetic' },
  { id: 'excited', label: '[excited] High-Energy Hook' },
  { id: 'serious', label: '[serious] Documentary / Stakes' },
  { id: 'whispers', label: '[whispers] Suspense / Mystery' },
  { id: 'slowly', label: '[slowly] Measured / Dramatic' },
  { id: 'sad', label: '[sad] Reflective / Emotional' },
];

const LEGACY_GEMINI_TO_HEYGEN_VOICE: Record<string, string> = {
  charon: 'gareth',
  puck: 'bram',
  kore: 'nadine',
  fenrir: 'vincent',
  zephyr: 'lucian',
};

/**
 * Resolves the effective HeyGen OpenRouter voice ID and delivery style tag by prioritizing
 * the project's Direction > Voice & Cast settings (supporting dual dialogue speakers!) and
 * falling back cleanly to Studio Settings defaults.
 */
export function resolveHeyGenVoiceAndStyle(params: {
  projectVoice?: string;
  projectDeliveryStyle?: string;
  projectStyleTag?: string;
  studioDefaultVoice?: string;
  studioDefaultStyleTag?: string;
}): { voiceId: string; styleTag: string } {
  const rawProject = (params.projectVoice || '').trim().toLowerCase();
  const rawStudio = (params.studioDefaultVoice || '').trim().toLowerCase();

  let voiceId = 'nadine';
  if (rawProject && HEYGEN_DEFAULT_VOICES.includes(rawProject)) {
    voiceId = rawProject;
  } else if (rawProject && LEGACY_GEMINI_TO_HEYGEN_VOICE[rawProject]) {
    // If the user explicitly changed Studio Settings to a specific HeyGen voice and the project still
    // holds an untouched legacy default ('Charon'), prefer their Studio Settings voice; otherwise map it.
    if (rawStudio && HEYGEN_DEFAULT_VOICES.includes(rawStudio) && rawStudio !== 'nadine') {
      voiceId = rawStudio;
    } else {
      voiceId = LEGACY_GEMINI_TO_HEYGEN_VOICE[rawProject];
    }
  } else if (rawStudio && HEYGEN_DEFAULT_VOICES.includes(rawStudio)) {
    voiceId = rawStudio;
  }

  let styleTag = (params.projectStyleTag || '').trim().toLowerCase();
  if (!styleTag && params.studioDefaultStyleTag?.trim()) {
    styleTag = params.studioDefaultStyleTag.trim().toLowerCase();
  }
  if (!styleTag && params.projectDeliveryStyle) {
    const desc = params.projectDeliveryStyle.toLowerCase();
    if (/\b(whisper|hushed|eerie|creepy|secret)\b/.test(desc)) styleTag = 'whispers';
    else if (/\b(excited|hype|energetic|punchy|thrilled)\b/.test(desc)) styleTag = 'excited';
    else if (/\b(cheerful|upbeat|playful|happy|warm|witty)\b/.test(desc)) styleTag = 'cheerful';
    else if (/\b(serious|documentary|authoritative|grave|intense|stakes)\b/.test(desc)) styleTag = 'serious';
    else if (/\b(slow|measured|contemplative|calm|reflective)\b/.test(desc)) styleTag = 'slowly';
    else if (/\b(sad|melancholy|somber|tragic|emotional)\b/.test(desc)) styleTag = 'sad';
  }

  return { voiceId, styleTag };
}


