export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'code'; value: string }
  | { type: 'link'; href: string; label: InlineNode[]; blocked?: boolean };

export type TableAlign = 'left' | 'center' | 'right';

export type MdBlockNode =
  | { id: string; type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: InlineNode[]; raw: string }
  | { id: string; type: 'paragraph'; children: InlineNode[]; raw: string }
  | { id: string; type: 'blockquote'; children: MdBlockNode[]; raw: string }
  | { id: string; type: 'list'; ordered: boolean; items: InlineNode[][]; raw: string }
  | { id: string; type: 'code_block'; lang: string; value: string; raw: string }
  | { id: string; type: 'hr'; raw: string }
  | {
      id: string;
      type: 'table';
      headers: InlineNode[][];
      alignments: TableAlign[];
      rows: InlineNode[][][];
      raw: string;
    };

export type StyleTargetKey =
  | 'container'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'body'
  | 'blockquote'
  | 'code'
  | 'list'
  | 'table'
  | 'hr'
  | 'link';

export type BorderStyleKind = 'none' | 'solid' | 'dashed' | 'dotted';
export type TextAlignKind = 'left' | 'center' | 'right' | 'justify';

export interface ElementStyleRule {
  fontFamily: string;
  fontSize: number; // px
  fontWeight: number; // 300..800
  lineHeight: number; // unitless
  letterSpacing: number; // em
  color: string;
  textAlign: TextAlignKind;
  marginTop: number; // px
  marginBottom: number; // px
  paddingX: number; // px
  paddingY: number; // px
  backgroundColor: string;
  borderWidth: number; // px
  borderStyle: BorderStyleKind;
  borderColor: string;
  borderRadius: number; // px
  accentWidth: number; // px (left or bottom accent bar)
  accentPosition: 'none' | 'left' | 'bottom';
  accentColor: string;
}

export interface ContainerStyleRule {
  maxWidth: number; // px
  paddingX: number; // px
  paddingY: number; // px
  paragraphGap: number; // px
  backgroundColor: string;
  borderWidth: number; // px
  borderStyle: BorderStyleKind;
  borderColor: string;
  borderRadius: number; // px
  baseFontFamily: string;
}

export interface MarkdownStyleConfig {
  themeId: string;
  container: ContainerStyleRule;
  elements: Record<Exclude<StyleTargetKey, 'container'>, ElementStyleRule>;
}

export interface MarkdownPreset {
  id: string;
  name: string;
  description: string;
  isCustom?: boolean;
  config: MarkdownStyleConfig;
}

export type BlockStyleOverride = Partial<ElementStyleRule>;

export interface MarkdownDetectionResult {
  hasMarkdown: boolean;
  score: number;
  features: string[];
}
