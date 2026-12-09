/* Orbix Studio Floor Tile Textures - Cookscape / Orbix Studio */
(function () {
  var t1 = "assets/textures/floor/tex_1.jpg";
  var t2 = "assets/textures/floor/tex_2.jpg";
  var t3 = "assets/textures/floor/tex_3.jpg";
  var textures = {
    tile_1: t1,
    floor_tile_1: t1,
    designer_tile_1: t1,
    custom_tile_1: t1,
    tile_2: t2,
    floor_tile_2: t2,
    designer_tile_2: t2,
    custom_tile_2: t2,
    tile_3: t3,
    floor_tile_3: t3,
    designer_tile_3: t3,
    custom_tile_3: t3,
  };
  if (typeof window !== "undefined") {
    window.ORBIX_FLOOR_TEXTURES = textures;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = textures;
  }
})();
