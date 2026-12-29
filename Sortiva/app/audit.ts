import { digest, seal, validEntries } from "./spin";

export type Draw = {
  id: string;
  title: string;
  prize: string;
  total: number;
  ends: number;
  winner: string | null;
  entries: string | null;
  commitment: string | null;
  rosterHash: string | null;
  nonce: string | null;
  reveal: string | null;
};

export class IntegrityError extends Error {}

// Pin the observed draw, including its order, before trusting a reveal.
export async function verify(row: Draw, previous?: Draw) {
  if (!row.ends) return;
  if (
    previous &&
    (previous.commitment !== row.commitment ||
      previous.ends !== row.ends ||
      previous.rosterHash !== row.rosterHash ||
      (row.entries && previous.entries !== row.entries))
  )
    throw new IntegrityError();
  if (!row.commitment) {
    if (row.rosterHash || row.nonce || row.reveal) throw new IntegrityError();
    return; // historical draw made before the migration
  }
  if (!row.rosterHash) throw new IntegrityError();
  const entries = row.entries ?? previous?.entries;
  const result = row.winner ?? row.reveal;
  if (!entries && !row.winner) throw new IntegrityError();
  if (entries) {
    const names = JSON.parse(entries);
    if (
      !validEntries(names) ||
      names.length !== row.total ||
      (result && !names.includes(result)) ||
      (await digest(entries)) !== row.rosterHash
    )
      throw new IntegrityError();
  }
  if (
    result &&
    (!row.nonce ||
      (await seal(row.id, row.ends, row.rosterHash, result, row.nonce)) !==
        row.commitment)
  )
    throw new IntegrityError();
}
