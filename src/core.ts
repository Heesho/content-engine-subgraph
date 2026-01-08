import { BigInt } from "@graphprotocol/graph-ts";
import { Core__Launched as CoreLaunchedEvent } from "../generated/Core/Core";
import { Content as ContentTemplate, Rewarder as RewarderTemplate, Minter as MinterTemplate } from "../generated/templates";
import { Directory, Engine, Account, ContractToEngine } from "../generated/schema";
import { ZERO_BD, ZERO_BI, ONE_BI, DIRECTORY_ID, BI_18, BI_6 } from "./constants";
import { convertTokenToDecimal } from "./helpers";

export function handleCoreLaunched(event: CoreLaunchedEvent): void {
  // Load or create Directory entity (singleton)
  let directory = Directory.load(DIRECTORY_ID);
  if (directory == null) {
    directory = new Directory(DIRECTORY_ID);
    directory.engineCount = ZERO_BI;
    directory.contentCount = ZERO_BI;
    directory.collectCount = ZERO_BI;
    directory.collectVolume = ZERO_BD;
    directory.totalStaked = ZERO_BD;
    directory.totalMinted = ZERO_BD;
    directory.creatorRevenue = ZERO_BD;
    directory.ownerRevenue = ZERO_BD;
    directory.treasuryRevenue = ZERO_BD;
    directory.teamRevenue = ZERO_BD;
    directory.protocolRevenue = ZERO_BD;
  }
  directory.engineCount = directory.engineCount.plus(ONE_BI);
  directory.save();

  // Load or create launcher Account
  let launcher = Account.load(event.params.launcher.toHexString());
  if (launcher == null) {
    launcher = new Account(event.params.launcher.toHexString());
    launcher.txCount = ZERO_BI;
    launcher.save();
  }

  // Create new Engine entity
  let engine = new Engine(event.params.content.toHexString());
  engine.index = directory.engineCount.minus(ONE_BI);
  engine.launcher = event.params.launcher.toHexString();

  // Contract addresses
  engine.unit = event.params.unit;
  engine.minter = event.params.minter;
  engine.rewarder = event.params.rewarder;
  engine.auction = event.params.auction;
  engine.lpToken = event.params.lpToken;
  engine.treasury = event.params.auction; // Treasury is the auction contract
  engine.team = event.params.launcher; // Team is the launcher initially

  // Metadata
  engine.name = event.params.tokenName;
  engine.symbol = event.params.tokenSymbol;
  engine.uri = event.params.uri;

  // Launch parameters
  engine.donutAmount = convertTokenToDecimal(event.params.donutAmount, BI_18);
  engine.unitAmount = convertTokenToDecimal(event.params.unitAmount, BI_18);
  engine.initialUps = event.params.initialUps;
  engine.tailUps = event.params.tailUps;
  engine.halvingPeriod = event.params.halvingPeriod;
  engine.minInitPrice = convertTokenToDecimal(event.params.contentMinInitPrice, BI_6);

  // Auction parameters
  engine.auctionInitPrice = convertTokenToDecimal(event.params.auctionInitPrice, BI_18);
  engine.auctionEpochPeriod = event.params.auctionEpochPeriod;
  engine.auctionPriceMultiplier = convertTokenToDecimal(event.params.auctionPriceMultiplier, BI_18);
  engine.auctionMinInitPrice = convertTokenToDecimal(event.params.auctionMinInitPrice, BI_18);

  // Moderation
  engine.isModerated = event.params.contentIsModerated;

  // Stats
  engine.txCount = ZERO_BI;
  engine.contentCount = ZERO_BI;
  engine.collectCount = ZERO_BI;
  engine.collectVolume = ZERO_BD;
  engine.totalStaked = ZERO_BD;
  engine.totalMinted = ZERO_BD;

  // Minter state
  engine.minterActivePeriod = ZERO_BI;
  engine.minterLastMintedAt = ZERO_BI;

  // Fee revenue
  engine.creatorRevenue = ZERO_BD;
  engine.ownerRevenue = ZERO_BD;
  engine.treasuryRevenue = ZERO_BD;
  engine.teamRevenue = ZERO_BD;
  engine.protocolRevenue = ZERO_BD;

  // Timestamps
  engine.createdAt = event.block.timestamp;
  engine.createdAtBlock = event.block.number;
  engine.save();

  // Create lookup entities for rewarder and minter
  let rewarderLookup = new ContractToEngine(event.params.rewarder.toHexString());
  rewarderLookup.engine = event.params.content.toHexString();
  rewarderLookup.save();

  let minterLookup = new ContractToEngine(event.params.minter.toHexString());
  minterLookup.engine = event.params.content.toHexString();
  minterLookup.save();

  // Start indexing events from the new contracts
  ContentTemplate.create(event.params.content);
  RewarderTemplate.create(event.params.rewarder);
  MinterTemplate.create(event.params.minter);
}
