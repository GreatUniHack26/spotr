import rootConfig from '../../eslint.config.js';

export default [
  ...rootConfig,
  {
    // react-three-fiber elements take three.js props (position, intensity, geometry...).
    files: ['src/components/three/**/*.tsx'],
    rules: { 'react/no-unknown-property': 'off' },
  },
];
