import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

// Tailwind's important selector scopes utilities but skips the universal
// variable defaults. Keep those defaults on the app and its Radix portals too.
const scopeDefaults = {
  postcssPlugin: 'airbridge-tailwind-defaults',
  Rule(rule) {
    if (!rule.first?.prop?.startsWith('--tw-')) return;
    const roots = ['.ac-root', '.ac-portal'];
    // Radix renders overlays as elements. Leave native LuCI backdrops alone.
    if (rule.selector === '::backdrop') rule.remove();
    else if (rule.selectors.includes('*')) {
      rule.selectors = roots.flatMap((root) => [
        root,
        ...rule.selectors.map((selector) => root + ' ' + selector),
      ]);
    }
  },
};

export default { plugins: [tailwindcss(), scopeDefaults, autoprefixer()] };
