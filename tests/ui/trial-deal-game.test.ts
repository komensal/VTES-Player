/**
 * Playing a model-trial deal yourself (Profile > Saved games > Trial deals): the game a human is handed must be
 * EXACTLY the deal the models played (decks, seating, shuffles), with the human in the seat under test and the
 * Learned bot in the other four.
 */

import { describe, expect, it } from "vitest";
import { buildGame } from "../../src/ui/decks.ts";
import { PLAY_TRIAL_DEALS, PLAY_TRIAL_SEED, trialDealDeck, trialDealGame, trialDealState, trialTableDeal } from "../../src/ui/model-trial.ts";
import { TRAINING_SEATS } from "../../src/ui/training-games.ts";

describe("a trial deal played by hand", () => {
  it("offers the ten deals of the trial", () => {
    expect(PLAY_TRIAL_SEED).toBe(7);
    expect(PLAY_TRIAL_DEALS).toBe(10);
  });

  it("starts from exactly the state the models started from, for every deal", () => {
    for (let i = 0; i < PLAY_TRIAL_DEALS; i++) {
      const game = trialDealGame(PLAY_TRIAL_SEED, i);
      expect(buildGame(game.setup)).toEqual(trialDealState(trialTableDeal(PLAY_TRIAL_SEED, i)));
      expect(game.commands).toEqual([]);
    }
  });

  it("leaves the tested seat to the player and gives the other four to the Learned bot", () => {
    for (let i = 0; i < PLAY_TRIAL_DEALS; i++) {
      const deal = trialTableDeal(PLAY_TRIAL_SEED, i);
      const game = trialDealGame(PLAY_TRIAL_SEED, i);
      expect(game.botSeats).toHaveLength(4);
      expect(game.botSeats).not.toContain(deal.seat);
      expect([...game.botSeats!, deal.seat].sort()).toEqual([...TRAINING_SEATS].sort());
      expect(Object.values(game.botPlaystyles ?? {})).toEqual(["learned", "learned", "learned", "learned"]);
    }
  });

  it("names the deck the player sits with: the tables the Helium trial played", () => {
    const decks = Array.from({ length: PLAY_TRIAL_DEALS }, (_, i) => trialDealDeck(trialTableDeal(PLAY_TRIAL_SEED, i)).name);
    expect(decks).toEqual(["Nosferatu", "Malkavian", "Lasombra", "Tremere", "Ventrue", "Toreador", "Hecata", "Brujah", "Banu Haqim", "Gangrel"]);
  });
});
