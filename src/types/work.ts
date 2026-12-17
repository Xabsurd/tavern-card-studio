// ============================================================================
// Core 3-Layer Work Architecture & Schema 0.8 Type Definitions
// ============================================================================

export type CardSourceFormat =
  | "peach_work_export"
  | "chara_card_v3"
  | "chara_card_v2"
  | "chara_card_v1"
  | "peachland_panel_work";

export interface WorldBookEntry {
  id: string;
  title?: string;
  keywords: string[];
  content: string;
  enabled: boolean;
  alwaysActive: boolean;
  isRegex: boolean;
  insertOrder: number;
  groupName?: string;
  tokenBudget?: number;
}

export interface RegexScriptEntry {
  id: string;
  scriptName: string;
  findRegex: string;
  replaceString: string;
  disabled: boolean;
}

export interface DetectedStatusField {
  key: string;
  label: string;
  rawSample?: string;
  inferredKind: StateValueKind;
  min?: number;
  max?: number;
  unit?: string;
  options?: string[];
  initialValue: StateValue;
  source:
    | "status_tag"
    | "html_details"
    | "mc_block"
    | "system_prompt"
    | "schema_08"
    | "regex_script";
}

export interface ParsedCardSummary {
  sourceFormat: CardSourceFormat;
  title: string;
  tags: string[];
  coverUrl?: string;
  backgroundUrl?: string;
  backgroundMobileUrl?: string;
  shortIntro: string;
  detailIntroPlain: string;
  description: string;
  personality: string;
  scenario: string;
  systemPrompt: string;
  prefixPrompt: string;
  suffixPrompt: string;
  openingContent: string;
  openingWasSynthesized: boolean;
  alternateGreetings: string[];
  customCssSummary: string;
  worldBook: WorldBookEntry[];
  worldBookRawCount: number;
  regexScripts: RegexScriptEntry[];
  detectedStatusFields: DetectedStatusField[];
  hasNativeStatusBar: boolean;
  nativeStatusExcerpts: string[];
  existingSchemaState?: Record<string, Schema08StateDefinition>;
  existingSchemaActions?: Record<string, Schema08Action>;
  /** Compressed < 16 KB digest safe for commercial LLM analysis */
  analysisDigest: string;
  rawByteLength: number;
}

export interface OriginalCardArchive {
  fileName: string;
  importedAt: string;
  sourceFormat: CardSourceFormat;
  /** Lossless original JSON object preserved for archive viewer & export */
  raw: Record<string, unknown>;
  summary: ParsedCardSummary;
}

// ============================================================================
// Layer 1: State Layer (Official Schema 0.8)
// ============================================================================

export type StateValueKind = "boolean" | "number" | "string" | "enum" | "list";

export type StateValue = boolean | number | string | string[];

export type Schema08TypeSpec =
  | { kind: "boolean" }
  | { kind: "number"; min?: number; max?: number; unit?: string }
  | { kind: "string"; maxLength?: number }
  | { kind: "enum"; options: string[] }
  | { kind: "list"; itemKind: "string"; maxItems?: number };

export interface Schema08StateDefinition {
  label: string;
  type: Schema08TypeSpec;
  ownerKind: "run";
  write: "engine";
  access: {
    player: boolean;
    model: "all" | "read" | "none";
  };
  initial: {
    literal: StateValue;
  };
  /** Editorial metadata (non-runtime) */
  rationale?: string;
  inheritedFromCard?: boolean;
  recommendedDisplay?: WidgetDisplayType;
}

export interface Schema08ActionEffect {
  op: "set" | "add" | "push" | "remove";
  target: {
    definition: string;
    owner: { literal: { kind: "run" } };
  };
  value: { literal: StateValue } | { param: string };
}

export interface Schema08Action {
  label: string;
  params: Record<
    string,
    {
      kind: StateValueKind;
      min?: number;
      max?: number;
      options?: string[];
    }
  >;
  effects: Schema08ActionEffect[];
}

export interface StateOp {
  op: "set" | "add" | "push" | "remove";
  definition: string;
  value: StateValue;
  reason?: string;
}

export interface StateDelta {
  definition: string;
  label: string;
  op: StateOp["op"];
  before: StateValue;
  after: StateValue;
  deltaText: string;
  direction: "up" | "down" | "neutral";
  turn: number;
  timestamp: number;
  reason?: string;
}

export interface StateAuditEntry {
  turn: number;
  timestamp: number;
  accepted: Array<{ op: StateOp; before: StateValue; after: StateValue }>;
  rejected: Array<{ op: unknown; reason: string }>;
  parseFallback?: boolean;
  parseWarning?: string;
}

export interface StateLayer {
  schemaVersion: "0.8";
  state: {
    definitions: Record<string, Schema08StateDefinition>;
  };
  actions: Record<string, Schema08Action>;
  runtime: {
    turn: number;
    values: Record<string, StateValue>;
    lastDeltas: Record<string, StateDelta>;
    auditLog: StateAuditEntry[];
  };
}

// ============================================================================
// Layer 2: Panel Structure Layer (No runtime values, no skin tokens)
// ============================================================================

export type WidgetDisplayType =
  | "progress-bar"
  | "hearts"
  | "battery"
  | "number-badge"
  | "tag"
  | "boolean-pill"
  | "inventory-grid"
  | "timeline"
  | "stat-card";

export interface PanelWidget {
  id: string;
  stateKey: string;
  title: string;
  displayType: WidgetDisplayType;
  designedDisplay?: WidgetDisplayType;
  slot: "top-bar" | "sidebar" | "drawer";
  order: number;
  visible: boolean;
  config: {
    maxIcons?: number;
    showNumericValue?: boolean;
    columns?: 1 | 2 | 3;
    emphasis?: "normal" | "highlight" | "subtle";
    accentOverride?: string;
    icon?: string;
  };
}

export interface PanelStructureLayer {
  layout: {
    desktopMode: "left-panel" | "right-panel" | "top-hud";
    mobileMode: "collapsible-top-bar" | "bottom-sheet-drawer";
    panelWidth: number;
    density: "compact" | "comfortable" | "spacious";
  };
  chatChrome: {
    showAvatar: boolean;
    messageStyle: "novel-card" | "bubble" | "terminal-log";
    showTurnCounter: boolean;
    showQuickHints: boolean;
  };
  widgets: PanelWidget[];
}

// ============================================================================
// Layer 3: Skin / Theme Layer (Strictly isolated inside work sandbox)
// ============================================================================

export type SkinPattern =
  | "none"
  | "parchment-grain"
  | "crt-scanline"
  | "ink-wash"
  | "halftone-dots"
  | "grid-tech";

export type SkinShadowStyle = "soft" | "crisp" | "glow" | "flat";

export type SkinHeaderOrnament =
  | "none"
  | "gold-rule"
  | "cyber-brackets"
  | "seal-stamp"
  | "tape-strip";

export type DesignRules = Record<string, Record<string, string | number>>;
export interface Composition {
  header: string[];
  panel: "split" | "drawer";
  input: "inline" | "docked";
  byline: "none" | "speaker" | "index";
  paths: string[];
  styles: DesignRules;
  mobile: DesignRules;
}

export interface SkinLayer {
  composition?: Composition;
  directionId?: string;
  illustration?: "auto" | "none" | "city" | "ridge" | "woods" | "academy";
  finish?: "console" | "ledger" | "timeline" | "plain";
  glow?: boolean;
  presetId: string;
  name: string;
  rationale: string;
  palette: {
    canvasBg: string;
    surfaceBg: string;
    elevatedBg: string;
    border: string;
    textPrimary: string;
    textSecondary: string;
    accent: string;
    accentSoft: string;
    positive: string;
    warning: string;
    danger: string;
  };
  typography: {
    displayFont: string;
    bodyFont: string;
    monoFont: string;
    baseSizePx: number;
  };
  shape: {
    cardRadius: string;
    pillRadius: string;
    borderWidth: string;
  };
  decoration: {
    pattern: SkinPattern;
    shadowStyle: SkinShadowStyle;
    headerOrnament: SkinHeaderOrnament;
  };
  motion: {
    valueTransitionMs: number;
    highlightFlash: boolean;
  };
}

// ============================================================================
// Analysis, Design Directions, Patching, Versioning & Work Export Package
// ============================================================================

export interface WorldviewSummary {
  genre: string;
  era: string;
  tone: string;
  mainCharacters: string[];
  playerIdentity: string;
  coreConflict: string;
  summary: string;
}

export interface StateProposalItem {
  key: string;
  label: string;
  type: Schema08TypeSpec;
  initialValue: StateValue;
  recommendedDisplay: WidgetDisplayType;
  slot: "top-bar" | "sidebar" | "drawer";
  rationale: string;
  inheritedFromCard: boolean;
  accepted: boolean;
  maxIcons?: number;
  columns?: 1 | 2 | 3;
}

export interface CardAnalysisResult {
  worldview: WorldviewSummary;
  proposals: StateProposalItem[];
  analyzedAt: string;
  sourceMode: "llm" | "heuristic";
}

export interface StyleDirectionOption {
  source?: "model" | "local";
  id: string;
  name: string;
  tagline: string;
  rationale: string;
  archetype: string;
  featuredLabels?: string[];
  views?: { label: string; display: WidgetDisplayType }[];
  density?: PanelStructureLayer["layout"]["density"];
  panelWidth?: number;
  custom?: boolean;
  skin: SkinLayer;
  suggestedDesktopMode: PanelStructureLayer["layout"]["desktopMode"];
  suggestedMessageStyle: PanelStructureLayer["chatChrome"]["messageStyle"];
}

export interface ChatMessage {
  id: string;
  role: "assistant" | "user" | "system";
  content: string;
  turn: number;
  timestamp: number;
  deltas?: StateDelta[];
  matchedWorldBookTitles?: string[];
  rejectedOpsCount?: number;
  parseWarning?: string;
}

export type PatchLayerTarget = "panel" | "skin" | "state-definition";

export interface PatchDiffEntry {
  path: string;
  label: string;
  before: string;
  after: string;
}

export interface PatchOperation {
  layer: PatchLayerTarget;
  /** For widget updates, the exact widget ID */
  targetWidgetId?: string;
  /** For state definition updates, the exact state key */
  targetStateKey?: string;
  /** Partial fields to update cleanly without side effects */
  changes: Record<string, unknown>;
}

export interface PatchProposal {
  id: string;
  instruction: string;
  summary: string;
  layer: PatchLayerTarget;
  targetDescription: string;
  targetWidgetId?: string;
  targetStateKey?: string;
  operation: PatchOperation;
  diffs: PatchDiffEntry[];
  zeroSideEffectNote: string;
  createdAt: number;
}

export interface WorkVersionSnapshot {
  parentVersion?: number;
  version: number;
  id: string;
  summary: string;
  createdAt: number;
  stateDefinitions: Record<string, Schema08StateDefinition>;
  actions: Record<string, Schema08Action>;
  panelLayer: PanelStructureLayer;
  skinLayer: SkinLayer;
}

export interface PeachlandWorkPackage {
  format: "peachland-panel-work-v1";
  id: string;
  createdAt: string;
  updatedAt: string;
  originalCard: OriginalCardArchive;
  analysis: CardAnalysisResult;
  stateLayer: StateLayer;
  panelLayer: PanelStructureLayer;
  skinLayer: SkinLayer;
  designDirections: StyleDirectionOption[];
  selectedDirectionId?: string;
  messages: ChatMessage[];
  versions: WorkVersionSnapshot[];
  currentVersion: number;
}

// ============================================================================
// LLM Configuration (Client-supplied, never hardcoded or logged)
// ============================================================================

export type LLMProviderMode = "openai" | "anthropic";

export interface LLMConfig {
  provider: LLMProviderMode;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Optional explicit user toggle for local preview without API key */
  demoMode?: boolean;
}
