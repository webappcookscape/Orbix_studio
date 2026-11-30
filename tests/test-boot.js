const fs = require('fs');

console.log('Testing script evaluation...');
try {
  console.log('1. Loading orbix-core.js');
  require('../orbix-core.js');

  console.log('2. Loading orbix-3d.js');
  global.THREE = {
    Group: function () { this.children = []; },
    MeshStandardMaterial: function (p) { Object.assign(this, p); },
    MeshPhysicalMaterial: function (p) { Object.assign(this, p); },
    Color: function (hex) { this.hex = hex; this.getHex = () => this.hex; },
    RepeatWrapping: 1000,
    sRGBEncoding: 3001
  };
  global.window = {
    LAMINATES: [],
    OrbixCore: require('../orbix-core.js')
  };
  require('../orbix-3d.js');

  console.log('3. Loading app.js syntax check');
  const appCode = fs.readFileSync('app.js', 'utf8');
  new Function(appCode); // Syntax check

  console.log('✓ All scripts parsed without syntax errors!');
} catch (e) {
  console.error('ERROR during script test:', e);
}
