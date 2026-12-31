import type { Inputs, Vocabulary } from './board';

/** A small net as saved: `h1` and `h2` hidden units (ReLU), one output, the chance to win. Weights by input. */
export interface NetFile {
  vocabulary: Vocabulary;
  size: number;
  h1: number;
  h2: number;
  /** One or more nets whose outputs (before the squash) are averaged. */
  nets: { w1: number[]; b1: number[]; w2: number[]; b2: number[]; w3: number[]; b3: number }[];
}

/** A net as shipped (scripts/pilot-pack.py): the first layer in base64, one byte a weight, with a scale per hidden unit. */
export interface PackedNet extends Omit<NetFile, 'nets'> {
  nets: (Omit<NetFile['nets'][number], 'w1'> & { w1: string; scale: number[] })[];
}

export function unpack(packed: PackedNet): NetFile {
  return {
    ...packed,
    nets: packed.nets.map(({ w1, scale, ...rest }) => ({
      ...rest,
      w1: Array.from(atob(w1), (c, i) => ((c.charCodeAt(0) << 24) >> 24) * scale[i % scale.length]),
    })),
  };
}

interface Layers {
  w1: Float32Array;
  b1: Float32Array;
  w2: Float32Array;
  b2: Float32Array;
  w3: Float32Array;
  b3: number;
}

export class Net {
  private nets: Layers[];
  constructor(private file: NetFile) {
    this.nets = file.nets.map((n) => ({
      w1: Float32Array.from(n.w1),
      b1: Float32Array.from(n.b1),
      w2: Float32Array.from(n.w2),
      b2: Float32Array.from(n.b2),
      w3: Float32Array.from(n.w3),
      b3: n.b3,
    }));
  }

  /** The chance to win this position stands for; `only`: by one of its nets alone. */
  value(inputs: Inputs, only?: number): number {
    if (only !== undefined) return squash(this.logit(this.nets[only % this.nets.length], inputs));
    let sum = 0;
    for (const net of this.nets) sum += this.logit(net, inputs);
    return squash(sum / this.nets.length);
  }

  private logit(net: Layers, { at, x }: Inputs): number {
    const { h1, h2 } = this.file;
    const a = net.b1.slice();
    for (let k = 0; k < at.length; k += 1) {
      const row = at[k] * h1;
      const value = x[k];
      for (let j = 0; j < h1; j += 1) a[j] += value * net.w1[row + j];
    }
    let out = net.b3;
    for (let i = 0; i < h2; i += 1) {
      let sum = net.b2[i];
      for (let j = 0; j < h1; j += 1) if (a[j] > 0) sum += a[j] * net.w2[j * h2 + i];
      if (sum > 0) out += sum * net.w3[i];
    }
    return out;
  }
}

const squash = (z: number) => 1 / (1 + Math.exp(-z));
