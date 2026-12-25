import React from 'react';
import type {
  BlockStyleOverride,
  ElementStyleRule,
  InlineNode,
  MarkdownStyleConfig,
  MdBlockNode,
  StyleTargetKey,
} from './types';
import { buildMarkdownCssVars, ruleToInlineStyle } from './themes';

interface MarkdownRendererProps {
  blocks: MdBlockNode[];
  styleConfig: MarkdownStyleConfig;
  blockOverrides: Record<string, BlockStyleOverride>;
  selectedBlockId: string | null;
  onSelectBlock?: (blockId: string, elementKey: Exclude<StyleTargetKey, 'container'>) => void;
}

export function blockToStyleKey(block: MdBlockNode): Exclude<StyleTargetKey, 'container'> {
  switch (block.type) {
    case 'heading':
      return `h${block.level}` as Exclude<StyleTargetKey, 'container'>;
    case 'paragraph':
      return 'body';
    case 'blockquote':
      return 'blockquote';
    case 'code_block':
      return 'code';
    case 'list':
      return 'list';
    case 'table':
      return 'table';
    case 'hr':
      return 'hr';
  }
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  blocks,
  styleConfig,
  blockOverrides,
  selectedBlockId,
  onSelectBlock,
}) => {
  const linkRule = styleConfig.elements.link;
  const codeRule = styleConfig.elements.code;

  const renderInline = (nodes: InlineNode[]): React.ReactNode =>
    nodes.map((node, idx) => {
      switch (node.type) {
        case 'text':
          return <React.Fragment key={idx}>{node.value}</React.Fragment>;
        case 'strong':
          return <strong key={idx} className="font-bold">{renderInline(node.children)}</strong>;
        case 'em':
          return <em key={idx} className="italic">{renderInline(node.children)}</em>;
        case 'code':
          return (
            <code
              key={idx}
              style={{
                fontFamily: `"${codeRule.fontFamily}", monospace`,
                fontSize: '0.88em',
                backgroundColor: codeRule.backgroundColor === 'transparent' ? 'rgba(128,128,128,0.14)' : codeRule.backgroundColor,
                color: codeRule.color,
                padding: '0.1em 0.35em',
                borderRadius: '4px',
              }}
            >
              {node.value}
            </code>
          );
        case 'link':
          if (node.blocked) {
            return (
              <span
                key={idx}
                title="Unsafe URL blocked"
                className="line-through opacity-60"
              >
                {renderInline(node.label)}
              </span>
            );
          }
          return (
            <a
              key={idx}
              href={node.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              style={{
                color: linkRule.color,
                fontWeight: linkRule.fontWeight,
                textDecoration: 'underline',
                textUnderlineOffset: '2px',
              }}
            >
              {renderInline(node.label)}
            </a>
          );
      }
    });

  const mergeRule = (
    baseKey: Exclude<StyleTargetKey, 'container'>,
    blockId: string
  ): ElementStyleRule => {
    const base = styleConfig.elements[baseKey];
    const override = blockOverrides[blockId];
    return override ? { ...base, ...override } : base;
  };

  const renderBlock = (block: MdBlockNode, isNested = false): React.ReactNode => {
    const key = blockToStyleKey(block);
    const merged = mergeRule(key, block.id);
    const inlineStyle = ruleToInlineStyle(merged);
    const isSelected = selectedBlockId === block.id;
    const hasOverride = Boolean(blockOverrides[block.id] && Object.keys(blockOverrides[block.id]).length > 0);

    const selectableProps = onSelectBlock && !isNested
      ? {
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation();
            onSelectBlock(block.id, key);
          },
          className: `relative cursor-pointer transition-shadow rounded-[2px] ${
            isSelected
              ? 'ring-2 ring-[#e85d2a] ring-offset-2 ring-offset-transparent'
              : 'hover:ring-1 hover:ring-[#e85d2a]/45'
          }`,
          'data-block-id': block.id,
          'data-override': hasOverride ? 'true' : undefined,
        }
      : {};

    const overrideBadge = !isNested && (isSelected || hasOverride) ? (
      <span
        className="absolute -top-2.5 right-1 px-1.5 py-0 rounded text-[9px] font-mono leading-4 pointer-events-none select-none z-10"
        style={{
          backgroundColor: isSelected ? '#e85d2a' : '#262932',
          color: '#ffffff',
        }}
      >
        {key.toUpperCase()}{hasOverride ? ' · custom' : ''}
      </span>
    ) : null;

    if (block.type === 'heading') {
      const Tag = (`h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6');
      return (
        <div key={block.id} {...selectableProps}>
          {overrideBadge}
          <Tag style={{ ...inlineStyle, marginTop: isNested ? 0 : inlineStyle.marginTop }}>
            {renderInline(block.children)}
          </Tag>
        </div>
      );
    }

    if (block.type === 'paragraph') {
      return (
        <div key={block.id} {...selectableProps}>
          {overrideBadge}
          <p style={inlineStyle}>{renderInline(block.children)}</p>
        </div>
      );
    }

    if (block.type === 'blockquote') {
      return (
        <div key={block.id} {...selectableProps}>
          {overrideBadge}
          <blockquote style={inlineStyle}>
            {block.children.map((child) => renderBlock(child, true))}
          </blockquote>
        </div>
      );
    }

    if (block.type === 'list') {
      const ListTag = block.ordered ? 'ol' : 'ul';
      return (
        <div key={block.id} {...selectableProps}>
          {overrideBadge}
          <ListTag
            style={{
              ...inlineStyle,
              listStyleType: block.ordered ? 'decimal' : 'disc',
              listStylePosition: 'outside',
              paddingLeft: `${Math.max(18, merged.paddingX)}px`,
            }}
          >
            {block.items.map((item, idx) => (
              <li key={idx} style={{ marginBottom: `${Math.max(3, styleConfig.container.paragraphGap * 0.3)}px` }}>
                {renderInline(item)}
              </li>
            ))}
          </ListTag>
        </div>
      );
    }

    if (block.type === 'code_block') {
      return (
        <div key={block.id} {...selectableProps}>
          {overrideBadge}
          <pre
            style={{
              ...inlineStyle,
              overflowX: 'auto',
              whiteSpace: 'pre',
            }}
          >
            {block.lang && (
              <div className="text-[10px] opacity-55 mb-1.5 font-mono uppercase tracking-wider select-none">
                {block.lang}
              </div>
            )}
            <code style={{ fontFamily: 'inherit' }}>{block.value}</code>
          </pre>
        </div>
      );
    }

    if (block.type === 'hr') {
      return (
        <div key={block.id} {...selectableProps} style={{ paddingTop: 4, paddingBottom: 4 }}>
          {overrideBadge}
          <hr
            style={{
              border: 'none',
              marginTop: `${merged.marginTop}px`,
              marginBottom: `${merged.marginBottom}px`,
              borderTop: `${Math.max(1, merged.borderWidth || 1)}px ${merged.borderStyle === 'none' ? 'solid' : merged.borderStyle} ${merged.borderColor || '#d0d7de'}`,
            }}
          />
        </div>
      );
    }

    if (block.type === 'table') {
      const cellBorder =
        merged.borderStyle !== 'none' && merged.borderWidth > 0
          ? `${merged.borderWidth}px ${merged.borderStyle} ${merged.borderColor}`
          : '1px solid #d0d7de';
      return (
        <div key={block.id} {...selectableProps} className={`${selectableProps.className || ''} overflow-x-auto`}>
          {overrideBadge}
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              marginTop: `${merged.marginTop}px`,
              marginBottom: `${merged.marginBottom}px`,
              fontFamily: `"${merged.fontFamily}", system-ui, sans-serif`,
              fontSize: `${merged.fontSize}px`,
              lineHeight: merged.lineHeight,
              color: merged.color,
              backgroundColor: merged.backgroundColor,
              borderRadius: `${merged.borderRadius}px`,
              overflow: 'hidden',
            }}
          >
            <thead>
              <tr>
                {block.headers.map((h, i) => (
                  <th
                    key={i}
                    style={{
                      textAlign: block.alignments[i] || 'left',
                      padding: `${merged.paddingY}px ${merged.paddingX}px`,
                      border: cellBorder,
                      fontWeight: 700,
                    }}
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      style={{
                        textAlign: block.alignments[cIdx] || 'left',
                        padding: `${merged.paddingY}px ${merged.paddingX}px`,
                        border: cellBorder,
                      }}
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return null;
  };

  const cssVars = buildMarkdownCssVars(styleConfig);

  return (
    <article
      style={{
        ...cssVars,
        maxWidth: 'var(--md-max-w)',
        padding: 'var(--md-pad-y) var(--md-pad-x)',
        backgroundColor: 'var(--md-bg)',
        border: 'var(--md-border)',
        borderRadius: 'var(--md-radius)',
        fontFamily: 'var(--md-base-font)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'calc(var(--md-gap) * 0.25)',
      }}
      className="w-full mx-auto shadow-xl transition-colors"
      onClick={() => onSelectBlock?.('', 'body')}
    >
      {blocks.length === 0 ? (
        <p className="text-sm text-[#8e96a6] text-center py-10">
          Paste Markdown or drop a .md / .txt file to preview styled elements here.
        </p>
      ) : (
        blocks.map((block) => renderBlock(block))
      )}
    </article>
  );
};
