/* Dado Tile Backsplash Textures - Cookscape / Orbix Studio */
(function () {
  var d1 = "assets/textures/dado/tex_1.jpg";
  var d2 = "assets/textures/dado/tex_2.jpg";
  var d3 = "assets/textures/dado/tex_3.jpg";
  var d4 = "assets/textures/dado/tex_4.jpg";
  var d5 = "assets/textures/dado/tex_5.jpg";
  var textures = {
    dado_1: d1,
    dado_tile_1: d1,
    dado_2: d2,
    dado_tile_2: d2,
    dado_3: d3,
    dado_tile_3: d3,
    dado_4: d4,
    dado_tile_4: d4,
    dado_5: d5,
    dado_tile_5: d5,
    rhombus_sage: d1,
    chevron_mono: d2,
    subway_white: d4
  };
  if (typeof window !== "undefined") {
    window.ORBIX_DADO_TEXTURES = textures;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = textures;
  }
})();
