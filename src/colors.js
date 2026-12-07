// Default colour family for each shade. Admins can override per product.
const FAMILY = {
  BEIGE: 'BEIGE', IVORY: 'BEIGE', BONE: 'BEIGE', SAND: 'BEIGE', MIEL: 'BEIGE', CANVAS: 'BEIGE', CREAM: 'BEIGE',
  WHITE: 'WHITE', BLANCO: 'WHITE',
  GREY: 'GREY', GRAY: 'GREY', GREIGE: 'GREY', TAUPE: 'GREY', ANTHRACITE: 'GREY',
  OAK: 'BROWN', MOKA: 'BROWN', NOGAL: 'BROWN', LIGHT: 'BROWN', BROWN: 'BROWN',
  BLUE: 'BLUE', BLACK: 'BLACK', GREEN: 'GREEN',
};
const familyOf = (color) => FAMILY[String(color || '').toUpperCase()] || (color ? String(color).toUpperCase() : null);
module.exports = { FAMILY, familyOf };
