const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213", "221312", "231212",
  "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321", "232121", "111323", "131123", "131321",
  "112313", "132113", "132311", "211313", "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111", "111242", "121142", "121241", "114212",
  "124112", "124211", "411212", "421112", "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
] as const;

type Bar = { x: number; width: number };

function encodeCode128B(value: string) {
  const characters = Array.from(value, (character) => character.charCodeAt(0) - 32);
  if (!characters.length || characters.some((character) => character < 0 || character > 94)) throw new Error("El código contiene caracteres no compatibles con Code 128 B.");

  const startCode = 104;
  const checksum = characters.reduce((sum, character, index) => sum + character * (index + 1), startCode) % 103;
  const symbols = [startCode, ...characters, checksum, 106];
  const bars: Bar[] = [];
  let cursor = 10;

  for (const symbol of symbols) {
    const pattern = CODE128_PATTERNS[symbol];
    for (let index = 0; index < pattern.length; index += 1) {
      const width = Number(pattern[index]);
      if (index % 2 === 0) bars.push({ x: cursor, width });
      cursor += width;
    }
  }

  return { bars, viewWidth: cursor + 10 };
}

export default function Code128Barcode({ value, label }: { value: string; label: string }) {
  const { bars, viewWidth } = encodeCode128B(value);
  return <svg className="code128-barcode" viewBox={`0 0 ${viewWidth} 60`} role="img" aria-label={label} shapeRendering="crispEdges" preserveAspectRatio="none">
    <title>{label}</title>
    {bars.map((bar, index) => <rect key={index} x={bar.x} y="0" width={bar.width} height="60" fill="#111" />)}
  </svg>;
}
