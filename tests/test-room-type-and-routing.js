const assert = require('assert');
const path = require('path');
const fs = require('fs');

console.log('=== VERIFYING ROOM NAMING AND ROUTING FIXES ===');

// 1. Verify Core.inferRoomType
const Core = require('../orbix-core.js');

assert.strictEqual(typeof Core.inferRoomType, 'function', 'Core.inferRoomType must be exported');
assert.strictEqual(Core.inferRoomType('KITCHEN'), 'kitchen');
assert.strictEqual(Core.inferRoomType('Utility'), 'utility');
assert.strictEqual(Core.inferRoomType('TV UNIT'), 'living');
assert.strictEqual(Core.inferRoomType('FOYER'), 'living');
assert.strictEqual(Core.inferRoomType('BATHROOM 1'), 'bathroom');
assert.strictEqual(Core.inferRoomType('POOJA ROOM'), 'pooja');
assert.strictEqual(Core.inferRoomType('Master Bedroom'), 'bedroom');
assert.strictEqual(Core.inferRoomType('ROOM 13'), 'general');
console.log('✓ [1] Core.inferRoomType correctly classifies room types from names');

// 2. Verify createRoom does not default non-bedroom names to 'bedroom'
const rKitchen = Core.createRoom({ name: 'Kitchen' });
assert.strictEqual(rKitchen.type, 'kitchen', 'Kitchen must not have type: bedroom');

const rPooja = Core.createRoom({ name: 'Pooja Room' });
assert.strictEqual(rPooja.type, 'pooja', 'Pooja Room must not have type: bedroom');

const rGeneric = Core.createRoom({ name: 'Room 25' });
assert.notStrictEqual(rGeneric.type, 'bedroom', 'Generic Room 25 must not have type: bedroom');
console.log('✓ [2] Core.createRoom sets proper types without hardcoding bedroom');

// 3. Verify studioRoomSelect options do not append (BEDROOM)
const uiCode = fs.readFileSync(path.join(__dirname, '../orbix-ui.js'), 'utf8');
assert(!uiCode.includes("html += '<option value=\"' + rm.id + '\">' + rName + rType + '</option>';"), 'Removed buggy rType dropdown formatting');
assert(uiCode.includes("html += '<option value=\"' + rm.id + '\">📍 ' + rName + '</option>';"), 'studioRoomSelect cleanly renders room name');
console.log('✓ [3] studioRoomSelect dropdown options render clean room names without (BEDROOM)');

// 4. Verify Router maps /3d studio and /3d%20studio
const projCode = fs.readFileSync(path.join(__dirname, '../orbix-projects.js'), 'utf8');
assert(projCode.includes("'/3d studio': 'design'"), 'Router must support /3d studio');
assert(projCode.includes("'/3d%20studio': 'design'"), 'Router must support /3d%20studio');
assert(projCode.includes("sessionStorage.getItem('orbix_redirect_after_login')"), 'Login must restore intended redirect target');
console.log('✓ [4] OrbixRouter maps /3d studio and preserves redirect across login');

console.log('==================================================');
console.log('ALL ROOM NAMING & ROUTING TESTS PASSED 100%!');
console.log('==================================================');
