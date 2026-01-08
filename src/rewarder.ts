import { BigInt } from "@graphprotocol/graph-ts";
import {
  Rewarder__Deposited as RewarderDepositedEvent,
  Rewarder__Withdrawn as RewarderWithdrawnEvent,
  Rewarder__RewardPaid as RewarderRewardPaidEvent,
  Rewarder__RewardNotified as RewarderRewardNotifiedEvent,
} from "../generated/templates/Rewarder/Rewarder";
import {
  Directory,
  Engine,
  Account,
  EngineAccount,
  ContractToEngine,
} from "../generated/schema";
import { ZERO_BD, ZERO_BI, DIRECTORY_ID, BI_18, BI_6 } from "./constants";
import { convertTokenToDecimal, getEngineAccountId } from "./helpers";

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

export function handleRewarderDeposited(event: RewarderDepositedEvent): void {
  let rewarderAddress = event.address.toHexString();

  // Look up engine from rewarder address
  let lookup = ContractToEngine.load(rewarderAddress);
  if (lookup == null) return;

  let engine = Engine.load(lookup.engine);
  if (engine == null) return;

  let userAddress = event.params.user.toHexString();
  let amount = convertTokenToDecimal(event.params.amount, BI_6);

  // Update engine total staked
  engine.totalStaked = engine.totalStaked.plus(amount);
  engine.save();

  // Update directory total staked
  let directory = Directory.load(DIRECTORY_ID);
  if (directory != null) {
    directory.totalStaked = directory.totalStaked.plus(amount);
    directory.save();
  }

  // Update user account and engine account
  getOrCreateAccount(userAddress);
  let engineAccount = getOrCreateEngineAccount(lookup.engine, userAddress);
  engineAccount.staked = engineAccount.staked.plus(amount);
  engineAccount.save();
}

export function handleRewarderWithdrawn(event: RewarderWithdrawnEvent): void {
  let rewarderAddress = event.address.toHexString();

  // Look up engine from rewarder address
  let lookup = ContractToEngine.load(rewarderAddress);
  if (lookup == null) return;

  let engine = Engine.load(lookup.engine);
  if (engine == null) return;

  let userAddress = event.params.user.toHexString();
  let amount = convertTokenToDecimal(event.params.amount, BI_6);

  // Update engine total staked
  engine.totalStaked = engine.totalStaked.minus(amount);
  engine.save();

  // Update directory total staked
  let directory = Directory.load(DIRECTORY_ID);
  if (directory != null) {
    directory.totalStaked = directory.totalStaked.minus(amount);
    directory.save();
  }

  // Update engine account
  let engineAccount = getOrCreateEngineAccount(lookup.engine, userAddress);
  engineAccount.staked = engineAccount.staked.minus(amount);
  engineAccount.save();
}

export function handleRewarderRewardPaid(event: RewarderRewardPaidEvent): void {
  let rewarderAddress = event.address.toHexString();

  // Look up engine from rewarder address
  let lookup = ContractToEngine.load(rewarderAddress);
  if (lookup == null) return;

  let userAddress = event.params.user.toHexString();
  let amount = convertTokenToDecimal(event.params.reward, BI_18);

  // Update user account
  getOrCreateAccount(userAddress);

  // Update engine account rewards claimed
  let engineAccount = getOrCreateEngineAccount(lookup.engine, userAddress);
  engineAccount.rewardsClaimed = engineAccount.rewardsClaimed.plus(amount);
  engineAccount.save();
}

export function handleRewarderRewardNotified(event: RewarderRewardNotifiedEvent): void {
  // This event is emitted when new rewards are added to the rewarder
  // We track minting in the Minter handler instead
}
