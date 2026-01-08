import { BigInt } from "@graphprotocol/graph-ts";
import {
  Content__Created as ContentCreatedEvent,
  Content__Collected as ContentCollectedEvent,
  Content__Approved as ContentApprovedEvent,
  Content__IsModeratedSet as ContentIsModeratedSetEvent,
  Content__ModeratorsSet as ContentModeratorsSetEvent,
  Content__UriSet as ContentUriSetEvent,
  Content__TreasurySet as ContentTreasurySetEvent,
  Content__TeamSet as ContentTeamSetEvent,
} from "../generated/templates/Content/Content";
import {
  Directory,
  Engine,
  Account,
  EngineAccount,
  ContentPosition,
  Collect,
  Moderator,
  EngineDayData,
  EngineHourData,
  EngineMinuteData,
} from "../generated/schema";
import {
  ZERO_BD,
  ZERO_BI,
  ONE_BI,
  DIRECTORY_ID,
  BI_6,
  OWNER_FEE,
  CREATOR_FEE,
  TEAM_FEE,
  PROTOCOL_FEE,
} from "./constants";
import {
  convertTokenToDecimal,
  getContentPositionId,
  getCollectId,
  getEngineAccountId,
  getModeratorId,
  calculateFee,
  getDayTimestamp,
  getHourTimestamp,
  getMinuteTimestamp,
  getEngineDayDataId,
  getEngineHourDataId,
  getEngineMinuteDataId,
} from "./helpers";

function getOrCreateAccount(address: string): Account {
  let account = Account.load(address);
  if (account == null) {
    account = new Account(address);
    account.txCount = ZERO_BI;
    account.save();
  }
  return account;
}

function getOrCreateEngineAccount(
  engineAddress: string,
  accountAddress: string
): EngineAccount {
  let id = getEngineAccountId(engineAddress, accountAddress);
  let engineAccount = EngineAccount.load(id);
  if (engineAccount == null) {
    engineAccount = new EngineAccount(id);
    engineAccount.engine = engineAddress;
    engineAccount.account = accountAddress;
    engineAccount.collectCount = ZERO_BI;
    engineAccount.collectSpent = ZERO_BD;
    engineAccount.ownerEarned = ZERO_BD;
    engineAccount.contentCreated = ZERO_BI;
    engineAccount.creatorEarned = ZERO_BD;
    engineAccount.staked = ZERO_BD;
    engineAccount.rewardsClaimed = ZERO_BD;
  }
  return engineAccount;
}

export function handleContentCreated(event: ContentCreatedEvent): void {
  let engineAddress = event.address.toHexString();
  let engine = Engine.load(engineAddress);
  if (engine == null) return;

  let creatorAddress = event.params.to.toHexString();
  let tokenId = event.params.tokenId;

  // Get or create creator account
  let creator = getOrCreateAccount(creatorAddress);
  creator.txCount = creator.txCount.plus(ONE_BI);
  creator.save();

  // Get or create engine account for creator
  let creatorEngineAccount = getOrCreateEngineAccount(engineAddress, creatorAddress);
  creatorEngineAccount.contentCreated = creatorEngineAccount.contentCreated.plus(ONE_BI);
  creatorEngineAccount.save();

  // Create content position entity
  let contentId = getContentPositionId(engineAddress, tokenId);
  let content = new ContentPosition(contentId);
  content.engine = engineAddress;
  content.tokenId = tokenId;
  content.creator = creatorAddress;
  content.owner = creatorAddress;
  content.uri = event.params.uri;
  content.isApproved = !engine.isModerated;
  content.epochId = ZERO_BI;
  content.startTime = event.block.timestamp;
  content.initPrice = engine.minInitPrice;
  content.stake = ZERO_BD;
  content.collectCount = ZERO_BI;
  content.collectVolume = ZERO_BD;
  content.createdAt = event.block.timestamp;
  content.createdAtBlock = event.block.number;
  content.save();

  // Update engine stats
  engine.txCount = engine.txCount.plus(ONE_BI);
  engine.contentCount = engine.contentCount.plus(ONE_BI);
  engine.save();

  // Update directory stats
  let directory = Directory.load(DIRECTORY_ID);
  if (directory != null) {
    directory.contentCount = directory.contentCount.plus(ONE_BI);
    directory.save();
  }
}

export function handleContentCollected(event: ContentCollectedEvent): void {
  let engineAddress = event.address.toHexString();
  let engine = Engine.load(engineAddress);
  if (engine == null) return;

  let collectorAddress = event.params.to.toHexString();
  let tokenId = event.params.tokenId;
  let epochId = event.params.epochId;
  let price = convertTokenToDecimal(event.params.price, BI_6);

  let contentId = getContentPositionId(engineAddress, tokenId);
  let content = ContentPosition.load(contentId);
  if (content == null) return;

  let prevOwnerAddress = content.owner;
  let creatorAddress = content.creator;

  // Get or create collector account
  let collector = getOrCreateAccount(collectorAddress);
  collector.txCount = collector.txCount.plus(ONE_BI);
  collector.save();

  // Calculate fees
  let ownerFee = calculateFee(price, OWNER_FEE);
  let creatorFee = calculateFee(price, CREATOR_FEE);
  let teamFee = calculateFee(price, TEAM_FEE);
  let protocolFee = calculateFee(price, PROTOCOL_FEE);
  let treasuryFee = price.minus(ownerFee).minus(creatorFee).minus(teamFee).minus(protocolFee);

  // Update previous owner earnings
  getOrCreateAccount(prevOwnerAddress);
  let prevOwnerEngineAccount = getOrCreateEngineAccount(engineAddress, prevOwnerAddress);
  prevOwnerEngineAccount.ownerEarned = prevOwnerEngineAccount.ownerEarned.plus(ownerFee);
  prevOwnerEngineAccount.save();

  // Update creator earnings
  getOrCreateAccount(creatorAddress);
  let creatorEngineAccount = getOrCreateEngineAccount(engineAddress, creatorAddress);
  creatorEngineAccount.creatorEarned = creatorEngineAccount.creatorEarned.plus(creatorFee);
  creatorEngineAccount.save();

  // Update collector stats
  let collectorEngineAccount = getOrCreateEngineAccount(engineAddress, collectorAddress);
  collectorEngineAccount.collectCount = collectorEngineAccount.collectCount.plus(ONE_BI);
  collectorEngineAccount.collectSpent = collectorEngineAccount.collectSpent.plus(price);
  collectorEngineAccount.save();

  // Create collect entity
  let collectId = getCollectId(engineAddress, tokenId, epochId);
  let collect = new Collect(collectId);
  collect.engine = engineAddress;
  collect.content = contentId;
  collect.collector = collectorAddress;
  collect.prevOwner = prevOwnerAddress;
  collect.creator = creatorAddress;
  collect.tokenId = tokenId;
  collect.epochId = epochId;
  collect.price = price;
  collect.ownerFee = ownerFee;
  collect.creatorFee = creatorFee;
  collect.treasuryFee = treasuryFee;
  collect.teamFee = teamFee;
  collect.protocolFee = protocolFee;
  collect.timestamp = event.block.timestamp;
  collect.blockNumber = event.block.number;
  collect.txHash = event.transaction.hash;
  collect.save();

  // Update content state
  content.owner = collectorAddress;
  content.epochId = epochId.plus(ONE_BI);
  content.stake = price;
  content.startTime = event.block.timestamp;
  content.initPrice = price.times(BigInt.fromI32(2).toBigDecimal());
  content.collectCount = content.collectCount.plus(ONE_BI);
  content.collectVolume = content.collectVolume.plus(price);
  content.save();

  // Update engine stats
  engine.txCount = engine.txCount.plus(ONE_BI);
  engine.collectCount = engine.collectCount.plus(ONE_BI);
  engine.collectVolume = engine.collectVolume.plus(price);
  engine.creatorRevenue = engine.creatorRevenue.plus(creatorFee);
  engine.ownerRevenue = engine.ownerRevenue.plus(ownerFee);
  engine.treasuryRevenue = engine.treasuryRevenue.plus(treasuryFee);
  engine.teamRevenue = engine.teamRevenue.plus(teamFee);
  engine.protocolRevenue = engine.protocolRevenue.plus(protocolFee);
  engine.save();

  // Update directory stats
  let directory = Directory.load(DIRECTORY_ID);
  if (directory != null) {
    directory.collectCount = directory.collectCount.plus(ONE_BI);
    directory.collectVolume = directory.collectVolume.plus(price);
    directory.creatorRevenue = directory.creatorRevenue.plus(creatorFee);
    directory.ownerRevenue = directory.ownerRevenue.plus(ownerFee);
    directory.treasuryRevenue = directory.treasuryRevenue.plus(treasuryFee);
    directory.teamRevenue = directory.teamRevenue.plus(teamFee);
    directory.protocolRevenue = directory.protocolRevenue.plus(protocolFee);
    directory.save();
  }

  // Update time-series data
  let timestamp = event.block.timestamp;

  // Day data
  let dayTimestamp = getDayTimestamp(timestamp);
  let dayDataId = getEngineDayDataId(engineAddress, dayTimestamp);
  let dayData = EngineDayData.load(dayDataId);
  if (dayData == null) {
    dayData = new EngineDayData(dayDataId);
    dayData.engine = engineAddress;
    dayData.timestamp = dayTimestamp;
    dayData.collectCount = ZERO_BI;
    dayData.collectVolume = ZERO_BD;
  }
  dayData.collectCount = dayData.collectCount.plus(ONE_BI);
  dayData.collectVolume = dayData.collectVolume.plus(price);
  dayData.save();

  // Hour data
  let hourTimestamp = getHourTimestamp(timestamp);
  let hourDataId = getEngineHourDataId(engineAddress, hourTimestamp);
  let hourData = EngineHourData.load(hourDataId);
  if (hourData == null) {
    hourData = new EngineHourData(hourDataId);
    hourData.engine = engineAddress;
    hourData.timestamp = hourTimestamp;
    hourData.collectCount = ZERO_BI;
    hourData.collectVolume = ZERO_BD;
  }
  hourData.collectCount = hourData.collectCount.plus(ONE_BI);
  hourData.collectVolume = hourData.collectVolume.plus(price);
  hourData.save();

  // Minute data
  let minuteTimestamp = getMinuteTimestamp(timestamp);
  let minuteDataId = getEngineMinuteDataId(engineAddress, minuteTimestamp);
  let minuteData = EngineMinuteData.load(minuteDataId);
  if (minuteData == null) {
    minuteData = new EngineMinuteData(minuteDataId);
    minuteData.engine = engineAddress;
    minuteData.timestamp = minuteTimestamp;
    minuteData.collectCount = ZERO_BI;
    minuteData.collectVolume = ZERO_BD;
  }
  minuteData.collectCount = minuteData.collectCount.plus(ONE_BI);
  minuteData.collectVolume = minuteData.collectVolume.plus(price);
  minuteData.save();
}

export function handleContentApproved(event: ContentApprovedEvent): void {
  let engineAddress = event.address.toHexString();
  let tokenId = event.params.tokenId;

  let contentId = getContentPositionId(engineAddress, tokenId);
  let content = ContentPosition.load(contentId);
  if (content == null) return;

  content.isApproved = true;
  content.save();
}

export function handleContentIsModeratedSet(event: ContentIsModeratedSetEvent): void {
  let engineAddress = event.address.toHexString();
  let engine = Engine.load(engineAddress);
  if (engine == null) return;

  engine.isModerated = event.params.isModerated;
  engine.save();
}

export function handleContentModeratorsSet(event: ContentModeratorsSetEvent): void {
  let engineAddress = event.address.toHexString();
  let accountAddress = event.params.account.toHexString();

  getOrCreateAccount(accountAddress);

  let moderatorId = getModeratorId(engineAddress, accountAddress);
  let moderator = Moderator.load(moderatorId);
  if (moderator == null) {
    moderator = new Moderator(moderatorId);
    moderator.engine = engineAddress;
    moderator.account = accountAddress;
    moderator.assignedAt = event.block.timestamp;
  }
  moderator.isModerator = event.params.isModerator;
  moderator.save();
}

export function handleContentUriSet(event: ContentUriSetEvent): void {
  let engineAddress = event.address.toHexString();
  let engine = Engine.load(engineAddress);
  if (engine == null) return;

  engine.uri = event.params.uri;
  engine.save();
}

export function handleContentTreasurySet(event: ContentTreasurySetEvent): void {
  let engineAddress = event.address.toHexString();
  let engine = Engine.load(engineAddress);
  if (engine == null) return;

  engine.treasury = event.params.treasury;
  engine.save();
}

export function handleContentTeamSet(event: ContentTeamSetEvent): void {
  let engineAddress = event.address.toHexString();
  let engine = Engine.load(engineAddress);
  if (engine == null) return;

  engine.team = event.params.team;
  engine.save();
}
