/**
 * Hybrid logical clock: `<wall ms, 13 digits>-<counter, 4 digits>-<device short>`. Sorts correctly as a
 * plain string, stays ahead of every clock it has seen even when this device's clock is behind, and
 * the device part makes two devices' stamps never equal.
 */
export type Hlc = string;

const MAX_COUNTER = 9999;

function format(wall: number, counter: number, node: string): Hlc {
  return `${String(wall).padStart(13, "0")}-${String(counter).padStart(4, "0")}-${node}`;
}

function parse(hlc: Hlc): { wall: number; counter: number } {
  const [wall, counter] = hlc.split("-");

  return { wall: Number(wall), counter: Number(counter) };
}

/** Wall-clock part of a stamp, in epoch ms. */
export function hlcTime(hlc: Hlc): number {
  return parse(hlc).wall;
}

export type Clock = {
  /** A new stamp, greater than every stamp made or seen before. */
  now(): Hlc;
  /** Moves the clock past a stamp seen elsewhere (received from another device, or loaded from disk). */
  see(hlc: Hlc): void;
};

export function createClock(deviceId: string, physical: () => number = Date.now): Clock {
  // The UUIDv7's last characters are random; its first ones are a timestamp, the same on devices made together.
  const node = deviceId.replace(/-/g, "").slice(-8);

  let wall = 0;

  let counter = 0;

  return {
    now() {
      const t = physical();

      if (t > wall) {
        wall = t;

        counter = 0;
      } else if (counter < MAX_COUNTER) {
        counter++;
      } else {
        wall++;

        counter = 0;
      }

      return format(wall, counter, node);
    },

    see(hlc) {
      const seen = parse(hlc);

      if (seen.wall > wall || (seen.wall === wall && seen.counter > counter)) {
        wall = seen.wall;

        counter = seen.counter;
      }
    },
  };
}
