const TEMPLATES = {
  1: { I: ['#'] },
  2: { I: ['##'] },
  3: { I: ['###'], L: ['#.', '##'] },
  4: { I: ['####'], L: ['#.', '#.', '##'], O: ['##', '##'], T: ['###', '.#.'] },
  5: { L: ['#..', '#..', '###'], T: ['###', '.#.', '.#.'], X: ['.#.', '###', '.#.'] },
  6: { L: ['#..', '#..', '#..', '###'], O: ['###', '###'], T: ['###', '.#.', '.#.', '.#.'], X: ['.#.', '###', '.#.', '.#.'] },
  7: { L: ['#...', '#...', '#...', '####'], X: ['.#..', '####', '.#..', '.#..'] },
  8: { L: ['#...', '#...', '##..', '####'], O: ['####', '####'], T: ['####', '.#..', '.#..', '.##.'], X: ['.#..', '####', '.#..', '.##.'] },
};

export function normalize(cells) {
  const x = Math.min(...cells.map(cell => cell.x));
  const y = Math.min(...cells.map(cell => cell.y));
  return cells.map(cell => ({ ...cell, x: cell.x - x, y: cell.y - y }));
}

export function rotate(cells, direction = 1) {
  return normalize(cells.map(cell => ({ ...cell, x: -cell.y * direction, y: cell.x * direction })));
}

export function bounds(cells) {
  return { width: Math.max(...cells.map(cell => cell.x)) + 1,
    height: Math.max(...cells.map(cell => cell.y)) + 1 };
}

// Check connectivity and flood-fill the surrounding empty space to exclude holes.
export function validateShape(cells, count) {
  if (!cells.length || cells.length !== count || count < 1 || count > 8) return false;
  if (cells.some(cell => !Number.isInteger(cell.x) || !Number.isInteger(cell.y) || cell.x < 0 || cell.y < 0)) return false;
  const { width, height } = bounds(cells);
  if (width > 4 || height > 4) return false;
  const occupied = new Set(cells.map(cell => `${cell.x},${cell.y}`));
  if (occupied.size !== count) return false;
  const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const connected = new Set();
  const queue = [cells[0]];
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i];
    const key = `${x},${y}`;
    if (connected.has(key)) continue;
    connected.add(key);
    for (const [dx, dy] of offsets) {
      const neighbor = `${x + dx},${y + dy}`;
      if (occupied.has(neighbor) && !connected.has(neighbor)) queue.push({ x: x + dx, y: y + dy });
    }
  }
  if (connected.size !== count) return false;
  const outside = new Set();
  const flood = [{ x: -1, y: -1 }];
  for (let i = 0; i < flood.length; i++) {
    const { x, y } = flood[i];
    const key = `${x},${y}`;
    if (outside.has(key) || occupied.has(key) || x < -1 || y < -1 || x > width || y > height) continue;
    outside.add(key);
    for (const [dx, dy] of offsets) flood.push({ x: x + dx, y: y + dy });
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const key = `${x},${y}`;
      if (!occupied.has(key) && !outside.has(key)) return false;
    }
  }
  return true;
}

export const SHAPES = Object.fromEntries(Object.entries(TEMPLATES).map(([count, families]) => {
  const result = Object.entries(families).map(([family, rows]) => {
    const seed = rows.flatMap((row, y) => [...row].flatMap((value, x) => value === '#' ? [{ x, y }] : []));
    const variants = new Map();
    for (let mirror = 0; mirror < 2; mirror++) {
      let cells = normalize(seed.map(cell => ({ x: mirror ? -cell.x : cell.x, y: cell.y })));
      for (let turn = 0; turn < 4; turn++) {
        const ordered = [...cells].sort((a, b) => a.y - b.y || a.x - b.x);
        const key = ordered.map(cell => `${cell.x},${cell.y}`).join(';');
        if (!validateShape(ordered, Number(count))) throw new Error(`Invalid template: ${family}/${count}`);
        variants.set(key, ordered);
        cells = rotate(cells);
      }
    }
    return { family, variants: [...variants.values()] };
  });
  return [count, result];
}));

// Every family has an explicit structural condition, with no hashes or randomness.
export function shapeFamily(letters) {
  const keys = letters.map(letter => letter.normalize('NFKC').toLowerCase());
  const n = keys.length;
  const repeats = n - new Set(keys).size;
  const palindrome = n > 2 && keys.join('') === [...keys].reverse().join('');
  const adjacent = keys.some((letter,i)=>i > 0 && letter === keys[i-1]);
  if (n <= 2) return 'I';
  if (n === 3) return repeats ? 'L' : 'I';
  if (n === 4) return palindrome ? 'T' : !repeats ? 'I' : adjacent ? 'O' : 'L';
  if (n === 5) return !repeats ? 'L' : palindrome || !adjacent ? 'X' : 'T';
  if (n === 7) return repeats ? 'X' : 'L';
  // Six and eight cells share the same four structural classes.
  return palindrome ? 'X' : !repeats ? 'L' : adjacent ? 'O' : 'T';
}

export function chooseShape(count, letters) {
  if (letters.length !== count || !SHAPES[count]) throw new Error('文字数が一致しません。');
  const family = shapeFamily(letters);
  const shape = SHAPES[count].find(s => s.family === family);
  return { family, cells: shape.variants[0].map((cell, i) => ({ ...cell, letter: letters[i], id: i })) };
}
