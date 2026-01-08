import { BigInt } from "@graphprotocol/graph-ts";
import { Minter__Minted as MinterMintedEvent } from "../generated/templates/Minter/Minter";
import { Directory, Engine, ContractToEngine } from "../generated/schema";
import { ZERO_BD, DIRECTORY_ID, BI_18 } from "./constants";
import { convertTokenToDecimal } from "./helpers";

export function handleMinterMinted(event: MinterMintedEvent): void {
  let minterAddress = event.address.toHexString();

  // Look up engine from minter address
  let lookup = ContractToEngine.load(minterAddress);
  if (lookup == null) return;

  let engine = Engine.load(lookup.engine);
  if (engine == null) return;

  let amount = convertTokenToDecimal(event.params.weekly, BI_18);

  // Update minter state on engine
  let week = BigInt.fromI32(604800); // 7 days in seconds
  engine.minterActivePeriod = event.block.timestamp.div(week).times(week);
  engine.minterLastMintedAt = event.block.timestamp;
  engine.totalMinted = engine.totalMinted.plus(amount);
  engine.save();

  // Update directory total minted
  let directory = Directory.load(DIRECTORY_ID);
  if (directory != null) {
    directory.totalMinted = directory.totalMinted.plus(amount);
    directory.save();
  }
}
