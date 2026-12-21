/**
 * Local ESLint plugin enforcing Ciel design-system, mobile-performance, and
 * map-integrity invariants directly in the AST instead of Markdown prose.
 */

const BANNED_HEX_RE = /#(?:38BDF8|0284C7|05080F|0C1322|131E33|192742|1D2E4D|09101D)\b/i;
const ANY_HEX_RE = /#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})\b/i;
const BANNED_FONT_RE = /\b(?:Inter|DM Sans|Plus Jakarta Sans|Geist Mono|IBM Plex Mono)\b/;
const INVERT_RE = /invert\s*\(\s*1/i;
const DROP_SHADOW_RE = /\bdrop-shadow\s*\(/i;

function stringValue(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral') {
    return node.quasis.map((q) => q.value.raw).join('${expr}');
  }
  return null;
}

function propertyKeyName(prop) {
  if (!prop || !prop.key) return null;
  if (prop.key.type === 'Identifier' && !prop.computed) return prop.key.name;
  if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') return prop.key.value;
  return null;
}

export default {
  meta: { name: 'eslint-plugin-ciel', version: '1.0.0' },
  rules: {
    'no-hardcoded-hex': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow literal hex colors outside tokens/maps/utils' },
        schema: [],
      },
      create(context) {
        const check = (node, str) => {
          if (!str || str.startsWith('data:image/')) return;
          const m = str.match(ANY_HEX_RE);
          if (m) {
            context.report({
              node,
              message: `Hardcoded hex color "${m[0]}" is forbidden in UI components; use theme.tokens.* instead.`,
            });
          }
        };
        return {
          Literal(node) {
            if (typeof node.value === 'string') check(node, node.value);
          },
          TemplateLiteral(node) {
            for (const q of node.quasis) check(q, q.value.raw);
          },
        };
      },
    },

    'no-banned-palette-or-fonts': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow banned cyan/obsidian/navy hexes and banned fonts' },
        schema: [],
      },
      create(context) {
        const checkString = (node, str) => {
          if (!str) return;
          const hex = str.match(BANNED_HEX_RE);
          if (hex) {
            context.report({
              node,
              message: `Banned color "${hex[0]}" (cyan/obsidian/legacy blue-navy). Use Ciel graphite-slate or Sky Azure tokens.`,
            });
          }
        };
        return {
          Literal(node) {
            if (typeof node.value === 'string') checkString(node, node.value);
          },
          TemplateLiteral(node) {
            for (const q of node.quasis) checkString(q, q.value.raw);
          },
          Property(node) {
            const key = propertyKeyName(node);
            if (!key || !/fontFamily/i.test(key)) return;
            const val = stringValue(node.value);
            if (val && BANNED_FONT_RE.test(val)) {
              context.report({
                node: node.value,
                message: `Banned font family in "${val}". Use Geist sans or ui-monospace.`,
              });
            }
          },
        };
      },
    },

    'no-unscoped-hover': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Require &:hover rules in sx/styles to be gated by @media (hover: ...)',
        },
        schema: [],
      },
      create(context) {
        return {
          Property(node) {
            const key = propertyKeyName(node);
            if (!key || !key.includes('&:hover')) return;
            let cur = node.parent;
            while (cur) {
              if (cur.type === 'Property') {
                const parentKey = propertyKeyName(cur);
                if (parentKey && /@media\s*\([^)]*hover\s*:/i.test(parentKey)) return;
              }
              cur = cur.parent;
            }
            context.report({
              node,
              message:
                'Unscoped "&:hover" causes sticky touch highlights; gate inside "@media (hover: hover)" or "@media (hover: none)".',
            });
          },
        };
      },
    },

    'no-mobile-flicker-apis': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Forbid ctx.filter, live SVG <feTurbulence>/<feGaussianBlur>, mixBlendMode, and vehicle hero drop-shadow()',
        },
        schema: [],
      },
      create(context) {
        const filename = context.filename || '';
        const isHeroFile = /(?:StatusCard|StatusCardHero|GaragePage)\.jsx$/.test(filename);
        return {
          MemberExpression(node) {
            if (
              !node.computed &&
              node.object.type === 'Identifier' &&
              /^(?:ctx|sctx|nctx|tctx)$/i.test(node.object.name) &&
              node.property.type === 'Identifier' &&
              node.property.name === 'filter'
            ) {
              context.report({
                node,
                message:
                  'Canvas 2D ctx.filter is flaky on iOS Safari; use stepped paintSoftBox instead.',
              });
            }
          },
          JSXOpeningElement(node) {
            if (
              node.name.type === 'JSXIdentifier' &&
              (node.name.name === 'feTurbulence' || node.name.name === 'feGaussianBlur')
            ) {
              context.report({
                node,
                message: `Live SVG <${node.name.name}> inside UI cards flickers on mobile browsers.`,
              });
            }
          },
          Property(node) {
            const key = propertyKeyName(node);
            if (key === 'mixBlendMode' || key === 'mix-blend-mode') {
              context.report({
                node,
                message:
                  'mixBlendMode forces mobile RenderPass FBO flicker inside rounded/blurred cards.',
              });
            }
          },
          Literal(node) {
            if (isHeroFile && typeof node.value === 'string' && DROP_SHADOW_RE.test(node.value)) {
              context.report({
                node,
                message:
                  'Use bottom-36% masked tire contact shadows instead of CSS drop-shadow() on vehicle heroes.',
              });
            }
          },
        };
      },
    },

    'no-map-raster-invert': {
      meta: {
        type: 'problem',
        docs: { description: 'Forbid CSS/WebGL invert(1) on map basemaps' },
        schema: [],
      },
      create(context) {
        const check = (node, str) => {
          if (str && INVERT_RE.test(str)) {
            context.report({
              node,
              message:
                'Raster color inversion invert(1) is banned; resolve dark mode to native dark tiles.',
            });
          }
        };
        return {
          Literal(node) {
            if (typeof node.value === 'string') check(node, node.value);
          },
          TemplateLiteral(node) {
            for (const q of node.quasis) check(q, q.value.raw);
          },
        };
      },
    },

    'no-scrubber-min-stub': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Forbid Math.max(6, ...) minimum-width stubs on shared-axis scrubbers',
        },
        schema: [],
      },
      create(context) {
        return {
          CallExpression(node) {
            if (
              node.callee.type === 'MemberExpression' &&
              !node.callee.computed &&
              node.callee.object.type === 'Identifier' &&
              node.callee.object.name === 'Math' &&
              node.callee.property.type === 'Identifier' &&
              node.callee.property.name === 'max' &&
              node.arguments.length >= 2 &&
              node.arguments[0].type === 'Literal' &&
              node.arguments[0].value === 6
            ) {
              context.report({
                node,
                message:
                  'Math.max(6, ...) desynchronizes shared-axis scrubber fills from the thumb.',
              });
            }
          },
        };
      },
    },

    'no-digit-strip-number': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow Number/parseInt/parseFloat wrapping .replace(/[^0-9]/g, ...) which silently flips negative signs',
        },
        schema: [],
      },
      create(context) {
        const sourceCode = context.sourceCode;
        return {
          CallExpression(node) {
            const isNumericCast =
              node.callee.type === 'Identifier' &&
              (node.callee.name === 'Number' ||
                node.callee.name === 'parseInt' ||
                node.callee.name === 'parseFloat');
            if (!isNumericCast || node.arguments.length === 0) return;
            const argText = sourceCode.getText(node.arguments[0]);
            if (/\.replace\s*\(\s*\/\[\^0-9\]\/g?/.test(argText)) {
              context.report({
                node,
                message:
                  'Do not strip non-digits with /[^0-9]/ before Number/parseInt (silently drops minus signs); validate signed digits with /^(-?\\d+)/ instead.',
              });
            }
          },
        };
      },
    },
  },
};
