import { describe, expect, test } from "bun:test";
import {
  buildPostAudienceOptions,
  postAudienceFromParams,
  postDestinationConfirmCopy,
  postDestinationSummary,
} from "./post-audience";

describe("postAudienceFromParams", () => {
  test("always resolves to network", () => {
    expect(postAudienceFromParams({ scope: "network", teamId: "t1" })).toEqual({
      kind: "network",
    });
    expect(
      postAudienceFromParams({ teamId: "t1", teamName: "Acme" }),
    ).toEqual({ kind: "network" });
  });
});

describe("buildPostAudienceOptions", () => {
  test("only lists My network", () => {
    expect(
      buildPostAudienceOptions({
        teams: [{ id: "t1", name: "Acme" }],
        networkConnectionCount: 4,
      }).map((option) => option.key),
    ).toEqual(["network"]);
  });
});

describe("destination copy", () => {
  test("summarizes network only", () => {
    expect(postDestinationSummary({ kind: "network" }, 3)).toEqual({
      title: "My network",
      detail: "3 connections",
    });
  });

  test("confirm copy names the network", () => {
    expect(postDestinationConfirmCopy({ kind: "network" }, 2).title).toBe(
      "Post to your network?",
    );
  });
});
