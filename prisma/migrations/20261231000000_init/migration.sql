-- Extension used by player and team search.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MEN', 'WOMEN');

-- CreateEnum
CREATE TYPE "CompetitionKind" AS ENUM ('LEAGUE', 'CUP', 'INTERNATIONAL');

-- CreateEnum
CREATE TYPE "TeamKind" AS ENUM ('CLUB', 'NATIONAL');

-- CreateEnum
CREATE TYPE "PositionGroup" AS ENUM ('GOALKEEPER', 'DEFENDER', 'MIDFIELDER', 'FORWARD');

-- CreateEnum
CREATE TYPE "FixtureStatus" AS ENUM ('SCHEDULED', 'LIVE', 'HALF_TIME', 'FINISHED', 'POSTPONED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('GOAL', 'PENALTY_GOAL', 'OWN_GOAL', 'PENALTY_MISSED', 'YELLOW_CARD', 'SECOND_YELLOW', 'RED_CARD', 'SUBSTITUTION', 'VAR', 'PERIOD', 'COMMENTARY');

-- CreateEnum
CREATE TYPE "ActionType" AS ENUM ('PASS', 'SHOT', 'CARRY', 'TOUCH', 'TACKLE', 'INTERCEPTION', 'CLEARANCE', 'BLOCK', 'RECOVERY', 'FOUL');

-- CreateEnum
CREATE TYPE "EntityType" AS ENUM ('PLAYER', 'TEAM', 'COMPETITION', 'SEASON', 'FIXTURE');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('CONFIRMED', 'RUMOUR', 'OBSERVED');

-- CreateEnum
CREATE TYPE "TransferType" AS ENUM ('PERMANENT', 'LOAN', 'FREE', 'LOAN_RETURN', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "AchievementKind" AS ENUM ('TROPHY', 'AWARD');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'MODERATOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('KICKOFF', 'GOAL', 'RED_CARD', 'FULL_TIME', 'MILESTONE', 'TRANSFER', 'SOCIAL', 'FANTASY');

-- CreateEnum
CREATE TYPE "PostKind" AS ENUM ('TEXT', 'POLL', 'PREDICTION');

-- CreateEnum
CREATE TYPE "ReactionKind" AS ENUM ('LIKE', 'FIRE', 'LAUGH', 'SHOCK');

-- CreateEnum
CREATE TYPE "FollowTarget" AS ENUM ('USER', 'TEAM', 'PLAYER');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'ACTIONED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "DataProvider" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "homepage" TEXT NOT NULL,
    "licence" TEXT NOT NULL,
    "licenceUrl" TEXT NOT NULL,
    "attribution" TEXT NOT NULL,
    "usage" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "dataAsOf" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),

    CONSTRAINT "DataProvider_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ExternalMapping" (
    "id" SERIAL NOT NULL,
    "providerKey" TEXT NOT NULL,
    "entityType" "EntityType" NOT NULL,
    "externalId" TEXT NOT NULL,
    "internalId" INTEGER NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "method" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdentityCandidate" (
    "id" SERIAL NOT NULL,
    "providerKey" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "playerId" INTEGER NOT NULL,
    "candidateId" INTEGER NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "reasons" TEXT[],
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdentityCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RawSnapshot" (
    "id" SERIAL NOT NULL,
    "providerKey" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "payload" JSONB,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RawSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncRun" (
    "id" SERIAL NOT NULL,
    "providerKey" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "status" "SyncStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "stats" JSONB,
    "error" TEXT,

    CONSTRAINT "SyncRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Competition" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT,
    "countryCode" TEXT,
    "gender" "Gender" NOT NULL,
    "kind" "CompetitionKind" NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "Competition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Season" (
    "id" SERIAL NOT NULL,
    "competitionId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "startYear" INTEGER NOT NULL,
    "startDate" DATE,
    "endDate" DATE,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "Season_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "searchName" TEXT NOT NULL,
    "kind" "TeamKind" NOT NULL,
    "gender" "Gender" NOT NULL,
    "country" TEXT,
    "countryCode" TEXT,
    "city" TEXT,
    "foundedYear" INTEGER,
    "stadium" TEXT,
    "stadiumCapacity" INTEGER,
    "managerName" TEXT,
    "colour" TEXT,
    "altColour" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamSeason" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "groupName" TEXT NOT NULL DEFAULT '',
    "position" INTEGER,
    "played" INTEGER NOT NULL DEFAULT 0,
    "won" INTEGER NOT NULL DEFAULT 0,
    "drawn" INTEGER NOT NULL DEFAULT 0,
    "lost" INTEGER NOT NULL DEFAULT 0,
    "goalsFor" INTEGER NOT NULL DEFAULT 0,
    "goalsAgainst" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "pointsDeducted" INTEGER NOT NULL DEFAULT 0,
    "form" TEXT,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "TeamSeason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "searchName" TEXT NOT NULL,
    "gender" "Gender" NOT NULL,
    "birthDate" DATE,
    "nationality" TEXT,
    "nationalityCode" TEXT,
    "nationalTeamId" INTEGER,
    "heightCm" INTEGER,
    "weightKg" INTEGER,
    "preferredFoot" TEXT,
    "positionGroup" "PositionGroup",
    "primaryPosition" TEXT,
    "otherPositions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "currentTeamId" INTEGER,
    "currentTeamAsOf" DATE,
    "shirtNumber" INTEGER,
    "photoUrl" TEXT,
    "photoCredit" TEXT,
    "photoLicence" TEXT,
    "biography" TEXT,
    "biographySource" TEXT,
    "wikipediaUrl" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerTeamHistory" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE,
    "shirtNumber" INTEGER,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "PlayerTeamHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerSeasonStats" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "startYear" INTEGER NOT NULL,
    "appearances" INTEGER NOT NULL DEFAULT 0,
    "starts" INTEGER,
    "minutes" INTEGER,
    "goals" INTEGER NOT NULL DEFAULT 0,
    "assists" INTEGER,
    "yellowCards" INTEGER,
    "redCards" INTEGER,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "sourceKey" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerSeasonStats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fixture" (
    "id" SERIAL NOT NULL,
    "competitionId" INTEGER NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "stage" TEXT,
    "groupName" TEXT,
    "matchday" INTEGER,
    "kickoffAt" TIMESTAMP(3) NOT NULL,
    "kickoffExact" BOOLEAN NOT NULL DEFAULT true,
    "status" "FixtureStatus" NOT NULL,
    "minute" INTEGER,
    "addedMinute" INTEGER,
    "period" TEXT,
    "homeTeamId" INTEGER NOT NULL,
    "awayTeamId" INTEGER NOT NULL,
    "homeGoals" INTEGER,
    "awayGoals" INTEGER,
    "homeHalfTime" INTEGER,
    "awayHalfTime" INTEGER,
    "homePens" INTEGER,
    "awayPens" INTEGER,
    "venue" TEXT,
    "attendance" INTEGER,
    "referee" TEXT,
    "sourceKey" TEXT NOT NULL,
    "eventsSource" TEXT,
    "statsSource" TEXT,
    "hasActions" BOOLEAN NOT NULL DEFAULT false,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "isReplay" BOOLEAN NOT NULL DEFAULT false,
    "replayOfId" INTEGER,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Fixture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FixtureTeamStats" (
    "id" SERIAL NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "formation" TEXT,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "FixtureTeamStats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchEvent" (
    "id" SERIAL NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "type" "EventType" NOT NULL,
    "minute" INTEGER,
    "addedMinute" INTEGER,
    "teamId" INTEGER,
    "playerId" INTEGER,
    "relatedPlayerId" INTEGER,
    "detail" TEXT,
    "homeScore" INTEGER,
    "awayScore" INTEGER,
    "voidedAt" TIMESTAMP(3),
    "sourceKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerMatchStats" (
    "id" SERIAL NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "started" BOOLEAN NOT NULL,
    "onBench" BOOLEAN NOT NULL DEFAULT false,
    "shirtNumber" INTEGER,
    "position" TEXT,
    "gridSlot" INTEGER,
    "minuteOn" INTEGER,
    "minuteOff" INTEGER,
    "minutes" INTEGER,
    "goals" INTEGER NOT NULL DEFAULT 0,
    "assists" INTEGER,
    "yellowCards" INTEGER,
    "redCards" INTEGER,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "PlayerMatchStats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchAction" (
    "id" BIGSERIAL NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "playerId" INTEGER,
    "recipientId" INTEGER,
    "type" "ActionType" NOT NULL,
    "sequence" INTEGER NOT NULL,
    "possession" INTEGER,
    "minute" INTEGER NOT NULL,
    "x" REAL NOT NULL,
    "y" REAL NOT NULL,
    "endX" REAL,
    "endY" REAL,
    "success" BOOLEAN,
    "outcome" TEXT,
    "detail" TEXT,
    "xg" REAL,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "MatchAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Goal" (
    "id" SERIAL NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "competitionId" INTEGER NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "scorerId" INTEGER,
    "scorerName" TEXT NOT NULL,
    "assisterId" INTEGER,
    "minute" INTEGER,
    "addedMinute" INTEGER,
    "type" TEXT NOT NULL,
    "isOwnGoal" BOOLEAN NOT NULL DEFAULT false,
    "bodyPart" TEXT,
    "x" REAL,
    "y" REAL,
    "xg" REAL,
    "homeScore" INTEGER,
    "awayScore" INTEGER,
    "scoredOn" DATE NOT NULL,
    "videoUrl" TEXT,
    "videoLicence" TEXT,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transfer" (
    "id" SERIAL NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "playerId" INTEGER NOT NULL,
    "fromTeamId" INTEGER,
    "toTeamId" INTEGER,
    "status" "TransferStatus" NOT NULL,
    "type" "TransferType" NOT NULL,
    "date" DATE NOT NULL,
    "feeAmount" DOUBLE PRECISION,
    "feeCurrency" TEXT,
    "loanUntil" DATE,
    "sourceUrl" TEXT,
    "note" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketValue" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "MarketValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "id" SERIAL NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "kind" "AchievementKind" NOT NULL,
    "title" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "seasonId" INTEGER,
    "playerId" INTEGER,
    "teamId" INTEGER,
    "sourceKey" TEXT NOT NULL,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "authId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "bio" TEXT,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "timeZone" TEXT,
    "suspendedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Watchlist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Watchlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchlistItem" (
    "id" TEXT NOT NULL,
    "watchlistId" TEXT NOT NULL,
    "entityType" "EntityType" NOT NULL,
    "entityId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "inApp" BOOLEAN NOT NULL DEFAULT true,
    "email" BOOLEAN NOT NULL DEFAULT false,
    "push" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId","type")
);

-- CreateTable
CREATE TABLE "Post" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "kind" "PostKind" NOT NULL DEFAULT 'TEXT',
    "body" TEXT NOT NULL,
    "fixtureId" INTEGER,
    "competitionId" INTEGER,
    "homePick" INTEGER,
    "awayPick" INTEGER,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollOption" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "PollOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollVote" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,

    CONSTRAINT "PollVote_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateTable
CREATE TABLE "Comment" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reaction" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ReactionKind" NOT NULL,

    CONSTRAINT "Reaction_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateTable
CREATE TABLE "Follow" (
    "userId" TEXT NOT NULL,
    "targetType" "FollowTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Follow_pkey" PRIMARY KEY ("userId","targetType","targetId")
);

-- CreateTable
CREATE TABLE "Block" (
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Block_pkey" PRIMARY KEY ("blockerId","blockedId")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "postId" TEXT,
    "commentId" TEXT,
    "reason" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyGame" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "budget" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "rules" JSONB NOT NULL DEFAULT '{}',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FantasyGame_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyGameweek" (
    "id" SERIAL NOT NULL,
    "gameId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FantasyGameweek_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyPlayer" (
    "gameId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "position" "PositionGroup" NOT NULL,
    "teamId" INTEGER NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "FantasyPlayer_pkey" PRIMARY KEY ("gameId","playerId")
);

-- CreateTable
CREATE TABLE "FantasyTeam" (
    "id" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bank" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyPick" (
    "teamId" TEXT NOT NULL,
    "gameweekId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "isStarter" BOOLEAN NOT NULL,
    "benchOrder" INTEGER,
    "isCaptain" BOOLEAN NOT NULL DEFAULT false,
    "isVice" BOOLEAN NOT NULL DEFAULT false,
    "buyPrice" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "FantasyPick_pkey" PRIMARY KEY ("teamId","gameweekId","playerId")
);

-- CreateTable
CREATE TABLE "FantasyTransfer" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "gameweekId" INTEGER NOT NULL,
    "outId" INTEGER NOT NULL,
    "inId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyPoint" (
    "id" SERIAL NOT NULL,
    "gameweekId" INTEGER NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "rule" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "quantity" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyTeamScore" (
    "teamId" TEXT NOT NULL,
    "gameweekId" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "transferHit" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FantasyTeamScore_pkey" PRIMARY KEY ("teamId","gameweekId")
);

-- CreateTable
CREATE TABLE "FantasyLeague" (
    "id" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isPublic" BOOLEAN NOT NULL,
    "joinCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyLeague_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyLeagueMember" (
    "leagueId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyLeagueMember_pkey" PRIMARY KEY ("leagueId","teamId")
);

-- CreateIndex
CREATE INDEX "ExternalMapping_entityType_internalId_idx" ON "ExternalMapping"("entityType", "internalId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalMapping_providerKey_entityType_externalId_key" ON "ExternalMapping"("providerKey", "entityType", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "IdentityCandidate_playerId_candidateId_key" ON "IdentityCandidate"("playerId", "candidateId");

-- CreateIndex
CREATE INDEX "RawSnapshot_fetchedAt_idx" ON "RawSnapshot"("fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RawSnapshot_providerKey_resource_sha256_key" ON "RawSnapshot"("providerKey", "resource", "sha256");

-- CreateIndex
CREATE INDEX "SyncRun_providerKey_startedAt_idx" ON "SyncRun"("providerKey", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Competition_slug_key" ON "Competition"("slug");

-- CreateIndex
CREATE INDEX "Season_startYear_idx" ON "Season"("startYear");

-- CreateIndex
CREATE UNIQUE INDEX "Season_competitionId_label_key" ON "Season"("competitionId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "Team_slug_key" ON "Team"("slug");

-- CreateIndex
CREATE INDEX "Team_searchName_trgm" ON "Team" USING GIN ("searchName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Team_kind_gender_idx" ON "Team"("kind", "gender");

-- CreateIndex
CREATE INDEX "Team_countryCode_idx" ON "Team"("countryCode");

-- CreateIndex
CREATE INDEX "TeamSeason_seasonId_groupName_position_idx" ON "TeamSeason"("seasonId", "groupName", "position");

-- CreateIndex
CREATE UNIQUE INDEX "TeamSeason_teamId_seasonId_groupName_key" ON "TeamSeason"("teamId", "seasonId", "groupName");

-- CreateIndex
CREATE UNIQUE INDEX "Player_slug_key" ON "Player"("slug");

-- CreateIndex
CREATE INDEX "Player_searchName_trgm" ON "Player" USING GIN ("searchName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Player_gender_positionGroup_idx" ON "Player"("gender", "positionGroup");

-- CreateIndex
CREATE INDEX "Player_currentTeamId_idx" ON "Player"("currentTeamId");

-- CreateIndex
CREATE INDEX "Player_nationalityCode_idx" ON "Player"("nationalityCode");

-- CreateIndex
CREATE INDEX "Player_birthDate_idx" ON "Player"("birthDate");

-- CreateIndex
CREATE INDEX "PlayerTeamHistory_teamId_toDate_idx" ON "PlayerTeamHistory"("teamId", "toDate");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerTeamHistory_playerId_teamId_fromDate_key" ON "PlayerTeamHistory"("playerId", "teamId", "fromDate");

-- CreateIndex
CREATE INDEX "PlayerSeasonStats_startYear_goals_idx" ON "PlayerSeasonStats"("startYear", "goals" DESC);

-- CreateIndex
CREATE INDEX "PlayerSeasonStats_seasonId_goals_idx" ON "PlayerSeasonStats"("seasonId", "goals" DESC);

-- CreateIndex
CREATE INDEX "PlayerSeasonStats_teamId_startYear_idx" ON "PlayerSeasonStats"("teamId", "startYear");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerSeasonStats_playerId_teamId_seasonId_key" ON "PlayerSeasonStats"("playerId", "teamId", "seasonId");

-- CreateIndex
CREATE INDEX "Fixture_kickoffAt_idx" ON "Fixture"("kickoffAt");

-- CreateIndex
CREATE INDEX "Fixture_status_kickoffAt_idx" ON "Fixture"("status", "kickoffAt");

-- CreateIndex
CREATE INDEX "Fixture_seasonId_matchday_idx" ON "Fixture"("seasonId", "matchday");

-- CreateIndex
CREATE INDEX "Fixture_homeTeamId_kickoffAt_idx" ON "Fixture"("homeTeamId", "kickoffAt");

-- CreateIndex
CREATE INDEX "Fixture_awayTeamId_kickoffAt_idx" ON "Fixture"("awayTeamId", "kickoffAt");

-- CreateIndex
CREATE UNIQUE INDEX "FixtureTeamStats_fixtureId_teamId_key" ON "FixtureTeamStats"("fixtureId", "teamId");

-- CreateIndex
CREATE INDEX "MatchEvent_fixtureId_sequence_idx" ON "MatchEvent"("fixtureId", "sequence");

-- CreateIndex
CREATE INDEX "MatchEvent_playerId_idx" ON "MatchEvent"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchEvent_fixtureId_dedupeKey_key" ON "MatchEvent"("fixtureId", "dedupeKey");

-- CreateIndex
CREATE INDEX "PlayerMatchStats_playerId_idx" ON "PlayerMatchStats"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerMatchStats_fixtureId_playerId_key" ON "PlayerMatchStats"("fixtureId", "playerId");

-- CreateIndex
CREATE INDEX "MatchAction_fixtureId_type_sequence_idx" ON "MatchAction"("fixtureId", "type", "sequence");

-- CreateIndex
CREATE INDEX "MatchAction_playerId_type_idx" ON "MatchAction"("playerId", "type");

-- CreateIndex
CREATE INDEX "Goal_scoredOn_id_idx" ON "Goal"("scoredOn" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Goal_scorerId_scoredOn_idx" ON "Goal"("scorerId", "scoredOn");

-- CreateIndex
CREATE INDEX "Goal_assisterId_idx" ON "Goal"("assisterId");

-- CreateIndex
CREATE INDEX "Goal_teamId_scoredOn_idx" ON "Goal"("teamId", "scoredOn");

-- CreateIndex
CREATE INDEX "Goal_seasonId_idx" ON "Goal"("seasonId");

-- CreateIndex
CREATE INDEX "Goal_competitionId_scoredOn_idx" ON "Goal"("competitionId", "scoredOn");

-- CreateIndex
CREATE UNIQUE INDEX "Goal_fixtureId_dedupeKey_key" ON "Goal"("fixtureId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "Transfer_dedupeKey_key" ON "Transfer"("dedupeKey");

-- CreateIndex
CREATE INDEX "Transfer_status_date_idx" ON "Transfer"("status", "date" DESC);

-- CreateIndex
CREATE INDEX "Transfer_playerId_date_idx" ON "Transfer"("playerId", "date");

-- CreateIndex
CREATE INDEX "Transfer_fromTeamId_idx" ON "Transfer"("fromTeamId");

-- CreateIndex
CREATE INDEX "Transfer_toTeamId_idx" ON "Transfer"("toTeamId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketValue_playerId_date_key" ON "MarketValue"("playerId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Achievement_dedupeKey_key" ON "Achievement"("dedupeKey");

-- CreateIndex
CREATE INDEX "Achievement_playerId_idx" ON "Achievement"("playerId");

-- CreateIndex
CREATE INDEX "Achievement_teamId_idx" ON "Achievement"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "User_authId_key" ON "User"("authId");

-- CreateIndex
CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");

-- CreateIndex
CREATE UNIQUE INDEX "Watchlist_userId_name_key" ON "Watchlist"("userId", "name");

-- CreateIndex
CREATE INDEX "WatchlistItem_entityType_entityId_idx" ON "WatchlistItem"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "WatchlistItem_watchlistId_entityType_entityId_key" ON "WatchlistItem"("watchlistId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

-- CreateIndex
CREATE INDEX "Post_createdAt_idx" ON "Post"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "Post_authorId_createdAt_idx" ON "Post"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "Post_fixtureId_idx" ON "Post"("fixtureId");

-- CreateIndex
CREATE INDEX "Post_competitionId_idx" ON "Post"("competitionId");

-- CreateIndex
CREATE INDEX "Comment_postId_createdAt_idx" ON "Comment"("postId", "createdAt");

-- CreateIndex
CREATE INDEX "Follow_targetType_targetId_idx" ON "Follow"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "Report_status_createdAt_idx" ON "Report"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Report_reporterId_postId_key" ON "Report"("reporterId", "postId");

-- CreateIndex
CREATE UNIQUE INDEX "Report_reporterId_commentId_key" ON "Report"("reporterId", "commentId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyGame_slug_key" ON "FantasyGame"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyGameweek_gameId_number_key" ON "FantasyGameweek"("gameId", "number");

-- CreateIndex
CREATE INDEX "FantasyPlayer_gameId_position_price_idx" ON "FantasyPlayer"("gameId", "position", "price");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyTeam_gameId_userId_key" ON "FantasyTeam"("gameId", "userId");

-- CreateIndex
CREATE INDEX "FantasyTransfer_teamId_gameweekId_idx" ON "FantasyTransfer"("teamId", "gameweekId");

-- CreateIndex
CREATE INDEX "FantasyPoint_gameweekId_playerId_idx" ON "FantasyPoint"("gameweekId", "playerId");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyPoint_gameweekId_fixtureId_playerId_rule_revision_key" ON "FantasyPoint"("gameweekId", "fixtureId", "playerId", "rule", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyLeague_joinCode_key" ON "FantasyLeague"("joinCode");

-- CreateIndex
CREATE INDEX "FantasyLeague_gameId_isPublic_idx" ON "FantasyLeague"("gameId", "isPublic");

-- AddForeignKey
ALTER TABLE "ExternalMapping" ADD CONSTRAINT "ExternalMapping_providerKey_fkey" FOREIGN KEY ("providerKey") REFERENCES "DataProvider"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdentityCandidate" ADD CONSTRAINT "IdentityCandidate_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdentityCandidate" ADD CONSTRAINT "IdentityCandidate_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RawSnapshot" ADD CONSTRAINT "RawSnapshot_providerKey_fkey" FOREIGN KEY ("providerKey") REFERENCES "DataProvider"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncRun" ADD CONSTRAINT "SyncRun_providerKey_fkey" FOREIGN KEY ("providerKey") REFERENCES "DataProvider"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Season" ADD CONSTRAINT "Season_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamSeason" ADD CONSTRAINT "TeamSeason_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamSeason" ADD CONSTRAINT "TeamSeason_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_currentTeamId_fkey" FOREIGN KEY ("currentTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_nationalTeamId_fkey" FOREIGN KEY ("nationalTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerTeamHistory" ADD CONSTRAINT "PlayerTeamHistory_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerTeamHistory" ADD CONSTRAINT "PlayerTeamHistory_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerSeasonStats" ADD CONSTRAINT "PlayerSeasonStats_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerSeasonStats" ADD CONSTRAINT "PlayerSeasonStats_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerSeasonStats" ADD CONSTRAINT "PlayerSeasonStats_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fixture" ADD CONSTRAINT "Fixture_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fixture" ADD CONSTRAINT "Fixture_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fixture" ADD CONSTRAINT "Fixture_homeTeamId_fkey" FOREIGN KEY ("homeTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fixture" ADD CONSTRAINT "Fixture_awayTeamId_fkey" FOREIGN KEY ("awayTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fixture" ADD CONSTRAINT "Fixture_replayOfId_fkey" FOREIGN KEY ("replayOfId") REFERENCES "Fixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixtureTeamStats" ADD CONSTRAINT "FixtureTeamStats_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixtureTeamStats" ADD CONSTRAINT "FixtureTeamStats_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchEvent" ADD CONSTRAINT "MatchEvent_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchEvent" ADD CONSTRAINT "MatchEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchEvent" ADD CONSTRAINT "MatchEvent_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchEvent" ADD CONSTRAINT "MatchEvent_relatedPlayerId_fkey" FOREIGN KEY ("relatedPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerMatchStats" ADD CONSTRAINT "PlayerMatchStats_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerMatchStats" ADD CONSTRAINT "PlayerMatchStats_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerMatchStats" ADD CONSTRAINT "PlayerMatchStats_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchAction" ADD CONSTRAINT "MatchAction_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchAction" ADD CONSTRAINT "MatchAction_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchAction" ADD CONSTRAINT "MatchAction_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchAction" ADD CONSTRAINT "MatchAction_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_scorerId_fkey" FOREIGN KEY ("scorerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_assisterId_fkey" FOREIGN KEY ("assisterId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_fromTeamId_fkey" FOREIGN KEY ("fromTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_toTeamId_fkey" FOREIGN KEY ("toTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketValue" ADD CONSTRAINT "MarketValue_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Achievement" ADD CONSTRAINT "Achievement_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Achievement" ADD CONSTRAINT "Achievement_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Achievement" ADD CONSTRAINT "Achievement_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Watchlist" ADD CONSTRAINT "Watchlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchlistItem" ADD CONSTRAINT "WatchlistItem_watchlistId_fkey" FOREIGN KEY ("watchlistId") REFERENCES "Watchlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollOption" ADD CONSTRAINT "PollOption_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "PollOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reaction" ADD CONSTRAINT "Reaction_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reaction" ADD CONSTRAINT "Reaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Follow" ADD CONSTRAINT "Follow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Block" ADD CONSTRAINT "Block_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Block" ADD CONSTRAINT "Block_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyGame" ADD CONSTRAINT "FantasyGame_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyGameweek" ADD CONSTRAINT "FantasyGameweek_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "FantasyGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPlayer" ADD CONSTRAINT "FantasyPlayer_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "FantasyGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPlayer" ADD CONSTRAINT "FantasyPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeam" ADD CONSTRAINT "FantasyTeam_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "FantasyGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeam" ADD CONSTRAINT "FantasyTeam_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPick" ADD CONSTRAINT "FantasyPick_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "FantasyTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPick" ADD CONSTRAINT "FantasyPick_gameweekId_fkey" FOREIGN KEY ("gameweekId") REFERENCES "FantasyGameweek"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPick" ADD CONSTRAINT "FantasyPick_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTransfer" ADD CONSTRAINT "FantasyTransfer_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "FantasyTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTransfer" ADD CONSTRAINT "FantasyTransfer_gameweekId_fkey" FOREIGN KEY ("gameweekId") REFERENCES "FantasyGameweek"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPoint" ADD CONSTRAINT "FantasyPoint_gameweekId_fkey" FOREIGN KEY ("gameweekId") REFERENCES "FantasyGameweek"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPoint" ADD CONSTRAINT "FantasyPoint_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyPoint" ADD CONSTRAINT "FantasyPoint_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeamScore" ADD CONSTRAINT "FantasyTeamScore_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "FantasyTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeamScore" ADD CONSTRAINT "FantasyTeamScore_gameweekId_fkey" FOREIGN KEY ("gameweekId") REFERENCES "FantasyGameweek"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyLeague" ADD CONSTRAINT "FantasyLeague_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "FantasyGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyLeague" ADD CONSTRAINT "FantasyLeague_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyLeagueMember" ADD CONSTRAINT "FantasyLeagueMember_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "FantasyLeague"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyLeagueMember" ADD CONSTRAINT "FantasyLeagueMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "FantasyTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
