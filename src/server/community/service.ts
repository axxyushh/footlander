import { z } from "zod";
import type { FollowTarget, User } from "@/generated/prisma/client";
import { ApiError, badRequest, conflict, forbidden, notFound } from "../api/errors";
import { audit } from "../audit";
import { db, Prisma } from "../db";
import { deliver } from "../notifications/notify";
import { fixtureListInclude, toFixtureDto } from "../queries/fixtures";
import { hit } from "../rate-limit";
import { cleanText, spamReason } from "./text";

const bodyText = (max: number) => z.string().transform(cleanText).pipe(z.string().min(1, "Write something first.").max(max, `Keep it under ${max} characters.`));

export const postInput = z
  .object({
    kind: z.enum(["TEXT", "POLL", "PREDICTION"]).default("TEXT"),
    body: bodyText(1_000),
    fixtureId: z.number().int().positive().nullish(),
    competitionId: z.number().int().positive().nullish(),
    options: z.array(bodyText(80)).max(6, "Use at most six options.").optional(),
    homePick: z.number().int().min(0).max(30).nullish(),
    awayPick: z.number().int().min(0).max(30).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "POLL" && new Set(v.options ?? []).size < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "Give at least two different options." });
    if (v.kind === "PREDICTION" && (!v.fixtureId || v.homePick == null || v.awayPick == null)) ctx.addIssue({ code: "custom", path: ["fixtureId"], message: "Choose a match and a score to predict." });
  });
export const commentInput = z.object({ body: bodyText(500) });

function assertCanWrite(user: User) {
  if (user.suspendedUntil && user.suspendedUntil > new Date()) throw forbidden(`You can't post until ${user.suspendedUntil.toISOString().slice(0, 10)}.`);
}

async function guardSpam(user: User, text: string, kind: "post" | "comment") {
  assertCanWrite(user);
  const rate = await hit(`${kind}:${user.id}`, kind === "post" ? { max: 6, windowSeconds: 600 } : { max: 20, windowSeconds: 600 });
  if (!rate.allowed) throw new ApiError(429, "rate_limited", `You're posting quickly. Try again in ${Math.ceil(rate.resetSeconds / 60)} min.`);
  const recent = kind === "post" ? await db.post.findMany({ where: { authorId: user.id }, orderBy: { createdAt: "desc" }, take: 10 }) : await db.comment.findMany({ where: { authorId: user.id }, orderBy: { createdAt: "desc" }, take: 10 });
  const reason = spamReason(text, recent);
  if (reason) throw badRequest(reason);
}

export async function createPost(user: User, input: z.output<typeof postInput>) {
  await guardSpam(user, input.body, "post");
  if (input.fixtureId) {
    const f = await db.fixture.findUnique({ where: { id: input.fixtureId } });
    if (!f) throw notFound("Match");
    if (input.kind === "PREDICTION" && (f.status !== "SCHEDULED" || f.kickoffAt <= new Date())) throw conflict("Predictions close at kick-off.");
  }
  if (input.competitionId && !(await db.competition.count({ where: { id: input.competitionId } }))) throw notFound("Competition");
  const prediction = input.kind === "PREDICTION";
  return db.post.create({
    data: {
      authorId: user.id, kind: input.kind, body: input.body, fixtureId: input.fixtureId ?? null, competitionId: input.competitionId ?? null,
      homePick: prediction ? input.homePick : null, awayPick: prediction ? input.awayPick : null,
      ...(input.kind === "POLL" ? { options: { create: [...new Set(input.options)].map((label, position) => ({ label, position })) } } : {}),
    },
  });
}

export async function deletePost(user: User, id: string) {
  const post = await db.post.findUnique({ where: { id } });
  if (!post) throw notFound("Post");
  if (post.authorId !== user.id) throw forbidden("Only the author can delete a post.");
  await db.post.delete({ where: { id } });
}

export async function addComment(user: User, postId: string, body: string) {
  await guardSpam(user, body, "comment");
  const post = await visiblePost(user, postId);
  const comment = await db.comment.create({ data: { postId, authorId: user.id, body } });
  if (post.authorId !== user.id) {
    await deliver({ type: "SOCIAL", dedupeKey: `comment:${comment.id}`, title: `${user.displayName} replied`, body: body.slice(0, 120), href: `/community/${postId}` }, [post.authorId]);
  }
  return comment;
}

async function blockedIds(userId: string | undefined): Promise<string[]> {
  if (!userId) return [];
  const rows = await db.block.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
  return rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId));
}

/** A hidden post, or one across a block in either direction, looks exactly like a missing one. */
async function visiblePost(user: User | null, id: string) {
  const post = await db.post.findUnique({ where: { id } });
  if (!post || post.hiddenAt || (await blockedIds(user?.id)).includes(post.authorId)) throw notFound("Post");
  return post;
}

export async function react(user: User, postId: string, kind: "LIKE" | "FIRE" | "LAUGH" | "SHOCK" | null) {
  assertCanWrite(user);
  await visiblePost(user, postId);
  const where = { postId_userId: { postId, userId: user.id } };
  if (kind) await db.reaction.upsert({ where, create: { postId, userId: user.id, kind }, update: { kind } });
  else await db.reaction.deleteMany({ where: { postId, userId: user.id } });
}

export async function vote(user: User, postId: string, optionId: string) {
  await visiblePost(user, postId);
  const option = await db.pollOption.findFirst({ where: { id: optionId, postId } });
  if (!option) throw notFound("Poll option");
  await db.pollVote.upsert({ where: { postId_userId: { postId, userId: user.id } }, create: { postId, userId: user.id, optionId }, update: { optionId } });
}

export async function setFollow(user: User, targetType: FollowTarget, targetId: string, on: boolean) {
  const where = { userId_targetType_targetId: { userId: user.id, targetType, targetId } };
  if (!on) {
    await db.follow.deleteMany({ where: { userId: user.id, targetType, targetId } });
    // The favourite is always one of the followed clubs.
    if (targetType === "TEAM") await db.user.updateMany({ where: { id: user.id, favouriteClubId: Number(targetId) || 0 }, data: { favouriteClubId: null } });
    return;
  }
  if (targetType === "USER" && targetId === user.id) throw badRequest("You can't follow yourself.");
  const exists = targetType === "USER" ? await db.user.count({ where: { id: targetId } }) : targetType === "TEAM" ? await db.team.count({ where: { id: Number(targetId) || 0 } }) : await db.player.count({ where: { id: Number(targetId) || 0 } });
  if (!exists) throw notFound("That account was");
  await db.follow.upsert({ where, create: { userId: user.id, targetType, targetId }, update: {} });
}

/** One favourite at a time. Choosing a club also follows it. */
export async function setFavouriteClub(user: User, clubId: number | null) {
  if (clubId !== null) {
    if (!(await db.team.count({ where: { id: clubId, kind: "CLUB" } }))) throw notFound("That club was");
    await setFollow(user, "TEAM", String(clubId), true);
  }
  await db.user.update({ where: { id: user.id }, data: { favouriteClubId: clubId } });
}

export async function setBlock(user: User, blockedId: string, on: boolean) {
  if (blockedId === user.id) throw badRequest("You can't block yourself.");
  if (!(await db.user.count({ where: { id: blockedId } }))) throw notFound("That account was");
  if (on) {
    await db.$transaction([
      db.block.upsert({ where: { blockerId_blockedId: { blockerId: user.id, blockedId } }, create: { blockerId: user.id, blockedId }, update: {} }),
      db.follow.deleteMany({ where: { targetType: "USER", OR: [{ userId: user.id, targetId: blockedId }, { userId: blockedId, targetId: user.id }] } }),
    ]);
  } else await db.block.deleteMany({ where: { blockerId: user.id, blockedId } });
}

const AUTO_HIDE_AT = 5;

export async function report(user: User, target: { postId?: string; commentId?: string }, reason: string) {
  const exists = target.postId ? await db.post.count({ where: { id: target.postId } }) : await db.comment.count({ where: { id: target.commentId } });
  if (!exists) throw notFound("Post");
  await db.report.createMany({ data: { reporterId: user.id, ...target, reason }, skipDuplicates: true });
  // Several independent reports hide content until a moderator has looked at it.
  if ((await db.report.count({ where: { ...target, status: "OPEN" } })) >= AUTO_HIDE_AT) {
    if (target.postId) await db.post.updateMany({ where: { id: target.postId, hiddenAt: null }, data: { hiddenAt: new Date() } });
    else await db.comment.updateMany({ where: { id: target.commentId, hiddenAt: null }, data: { hiddenAt: new Date() } });
  }
}

export const moderationInput = z.object({ action: z.enum(["hide", "restore", "dismiss", "suspend"]), days: z.number().int().min(1).max(365).default(7) });

export async function moderate(moderator: User, reportId: string, input: z.output<typeof moderationInput>) {
  const r = await db.report.findUnique({ where: { id: reportId }, include: { post: true, comment: true } });
  if (!r) throw notFound("Report");
  const authorId = r.post?.authorId ?? r.comment?.authorId;
  const same = r.postId ? { postId: r.postId } : { commentId: r.commentId };
  await db.$transaction(async (tx) => {
    if (input.action !== "dismiss") {
      const hiddenAt = input.action === "restore" ? null : new Date();
      if (r.postId) await tx.post.update({ where: { id: r.postId }, data: { hiddenAt } });
      if (r.commentId) await tx.comment.update({ where: { id: r.commentId }, data: { hiddenAt } });
    }
    if (input.action === "suspend" && authorId) {
      const author = await tx.user.findUniqueOrThrow({ where: { id: authorId } });
      if (author.role !== "USER") throw forbidden("Staff accounts can only be suspended by changing their role first.");
      await tx.user.update({ where: { id: authorId }, data: { suspendedUntil: new Date(Date.now() + input.days * 86_400_000) } });
    }
    await tx.report.updateMany({ where: { ...same, status: "OPEN" }, data: { status: ["dismiss", "restore"].includes(input.action) ? "DISMISSED" : "ACTIONED" } });
  });
  await audit(moderator.id, `moderation.${input.action}`, r.postId ? `post:${r.postId}` : `comment:${r.commentId}`, { reportId, authorId: authorId ?? null, days: input.action === "suspend" ? input.days : null });
}

const AUTHOR = { select: { id: true, handle: true, displayName: true, photoUrl: true, role: true } } as const;

export interface FeedOptions {
  authorId?: string;
  fixtureId?: number;
  competitionId?: number;
  following?: boolean;
  postId?: string;
  page?: number;
  pageSize?: number;
}

export async function feed(viewer: User | null, o: FeedOptions) {
  const blocked = await blockedIds(viewer?.id);
  const followed = o.following && viewer ? await db.follow.findMany({ where: { userId: viewer.id } }) : [];
  const where: Prisma.PostWhereInput = {
    hiddenAt: null,
    ...(o.postId ? { id: o.postId } : {}),
    authorId: { notIn: blocked, ...(o.authorId ? { equals: o.authorId } : {}) },
    ...(o.fixtureId ? { fixtureId: o.fixtureId } : {}),
    ...(o.competitionId ? { competitionId: o.competitionId } : {}),
  };
  if (o.following) {
    const of = (t: FollowTarget) => followed.filter((f) => f.targetType === t).map((f) => f.targetId);
    const teams = of("TEAM").map(Number);
    const players = of("PLAYER").map(Number);
    where.OR = [
      { authorId: { in: of("USER") } },
      ...(teams.length ? [{ fixture: { OR: [{ homeTeamId: { in: teams } }, { awayTeamId: { in: teams } }] } }] : []),
      ...(players.length ? [{ fixture: { playerStats: { some: { playerId: { in: players } } } } }] : []),
    ];
  }
  const pageSize = o.pageSize ?? 20;
  const [rows, total] = await Promise.all([
    db.post.findMany({
      where, orderBy: { createdAt: "desc" }, take: pageSize, skip: ((o.page ?? 1) - 1) * pageSize,
      include: { author: AUTHOR, competition: { select: { slug: true, name: true } }, fixture: { include: fixtureListInclude }, options: { orderBy: { position: "asc" }, include: { _count: { select: { votes: true } } } }, reactions: { select: { kind: true, userId: true } }, _count: { select: { comments: { where: { hiddenAt: null } } } } },
    }),
    db.post.count({ where }),
  ]);
  const votes = viewer ? new Map((await db.pollVote.findMany({ where: { userId: viewer.id, postId: { in: rows.map((r) => r.id) } } })).map((v) => [v.postId, v.optionId])) : new Map<string, string>();
  const posts = rows.map((p) => ({
    id: p.id, kind: p.kind, body: p.body, createdAt: p.createdAt.toISOString(), author: p.author, competition: p.competition, fixture: p.fixture ? toFixtureDto(p.fixture) : null, homePick: p.homePick, awayPick: p.awayPick,
    options: p.options.map((x) => ({ id: x.id, label: x.label, votes: x._count.votes })), myVote: votes.get(p.id) ?? null,
    reactions: Object.fromEntries((["LIKE", "FIRE", "LAUGH", "SHOCK"] as const).map((k) => [k, p.reactions.filter((r) => r.kind === k).length])) as Record<"LIKE" | "FIRE" | "LAUGH" | "SHOCK", number>,
    myReaction: p.reactions.find((r) => r.userId === viewer?.id)?.kind ?? null, comments: p._count.comments, isMine: p.authorId === viewer?.id,
  }));
  return { posts, total };
}
export type FeedPost = Awaited<ReturnType<typeof feed>>["posts"][number];

export async function listComments(viewer: User | null, postId: string) {
  const blocked = await blockedIds(viewer?.id);
  const rows = await db.comment.findMany({ where: { postId, hiddenAt: null, authorId: { notIn: blocked } }, include: { author: AUTHOR }, orderBy: { createdAt: "asc" }, take: 200 });
  return rows.map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt.toISOString(), author: c.author, isMine: c.authorId === viewer?.id }));
}
export type CommentDto = Awaited<ReturnType<typeof listComments>>[number];
