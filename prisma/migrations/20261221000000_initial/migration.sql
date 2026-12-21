-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Status" AS ENUM ('DRAFT', 'COMPLETED');

-- CreateEnum
CREATE TYPE "Goal" AS ENUM ('lose', 'hold', 'gain');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('f', 'm');

-- CreateEnum
CREATE TYPE "Activity" AS ENUM ('none', 'oneTwo', 'threeFour', 'fiveSeven');

-- CreateEnum
CREATE TYPE "Membership" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "credentialHash" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" "Status" NOT NULL DEFAULT 'DRAFT',
    "goal" "Goal",
    "sex" "Sex",
    "age" SMALLINT,
    "heightMm" SMALLINT,
    "weightG" INTEGER,
    "targetWeightG" INTEGER,
    "activity" "Activity",
    "submittedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "assessmentId" UUID NOT NULL,
    "bmi" DECIMAL(4,1) NOT NULL,
    "dailyKcal" INTEGER NOT NULL,
    "targetDate" DATE,
    "reviewDate" DATE,
    "curve" JSONB NOT NULL,
    "algoVersion" TEXT NOT NULL,
    "baseDate" DATE NOT NULL,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("assessmentId")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "userId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "status" "Membership" NOT NULL DEFAULT 'ACTIVE',
    "activatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_sessionId_key" ON "User"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "User_credentialHash_key" ON "User"("credentialHash");

-- CreateIndex
CREATE INDEX "User_expiresAt_idx" ON "User"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_userId_key" ON "Assessment"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_id_userId_key" ON "Assessment"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_sourceId_key" ON "Subscription"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_sourceId_userId_key" ON "Subscription"("sourceId", "userId");

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_sourceId_userId_fkey" FOREIGN KEY ("sourceId", "userId") REFERENCES "Assessment"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assessment" ADD CHECK (
 "version" >= 0 AND age BETWEEN 20 AND 78 AND "heightMm" BETWEEN 1200 AND 2200
 AND "weightG" BETWEEN 30000 AND 250000 AND "targetWeightG" BETWEEN 30000 AND 250000);
ALTER TABLE "Assessment" ADD CHECK (
 (status = 'DRAFT' AND "submittedAt" IS NULL) OR
 (status = 'COMPLETED' AND "submittedAt" IS NOT NULL AND
 num_nonnulls(goal,sex,age,"heightMm","weightG","targetWeightG",activity)=7));
ALTER TABLE "User" ADD CHECK (
 ("isDemo" AND "credentialHash" IS NULL AND "expiresAt" IS NULL)
 OR (NOT "isDemo" AND "credentialHash" IS NOT NULL AND "expiresAt" IS NOT NULL));
ALTER TABLE "Report" ADD CHECK (bmi>0 AND "dailyKcal">0 AND num_nonnulls("reviewDate","targetDate")=1);
