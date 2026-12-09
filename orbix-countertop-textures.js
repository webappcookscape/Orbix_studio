/* Realistic Granite Countertop Textures - Cookscape / Orbix Studio */
(function () {
  var gBlackGalaxy = "assets/textures/countertop/tex_1.jpg";
  var gKashmirWhite = "assets/textures/countertop/tex_2.jpg";
  var gTanBrown = "assets/textures/countertop/tex_3.jpg";

  var textures = {
    granite_black_galaxy: gBlackGalaxy,
    granite_1: gBlackGalaxy,
    black_galaxy: gBlackGalaxy,
    granite_kashmir_white: gKashmirWhite,
    granite_2: gKashmirWhite,
    kashmir_white: gKashmirWhite,
    river_white: gKashmirWhite,
    granite_tan_brown: gTanBrown,
    granite_3: gTanBrown,
    tan_brown: gTanBrown
  };

  if (typeof window !== "undefined") {
    window.ORBIX_COUNTERTOP_TEXTURES = textures;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = textures;
  }
})();
