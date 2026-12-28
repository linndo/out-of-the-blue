CREATE TYPE "public"."group_color" AS ENUM('raspberry', 'tangerine', 'honey', 'pistachio', 'fir', 'lagoon', 'blueberry', 'plum');--> statement-breakpoint
CREATE TYPE "public"."group_mode" AS ENUM('friends', 'secret_santa');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('organizer', 'member');--> statement-breakpoint
CREATE TYPE "public"."idea_kind" AS ENUM('idea', 'preference');--> statement-breakpoint
CREATE TYPE "public"."veto_reason" AS ENUM('already_has', 'does_not_fit');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"mode" "group_mode" DEFAULT 'friends' NOT NULL,
	"color" "group_color" NOT NULL,
	"invite_code" text NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "groups_invite_code_unique" UNIQUE("invite_code"),
	CONSTRAINT "groups_name_length" CHECK (char_length("groups"."name") between 1 and 60),
	CONSTRAINT "groups_invite_code_format" CHECK ("groups"."invite_code" ~ '^[ACDEFGHJKMNPQRTUVWXY34679]{10}$')
);
--> statement-breakpoint
CREATE TABLE "member_access" (
	"user_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_access_user_id_group_id_pk" PRIMARY KEY("user_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"birth_day" smallint,
	"birth_month" smallint,
	"role" "member_role" DEFAULT 'member' NOT NULL,
	"account_user_id" uuid,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_id_group_unique" UNIQUE("id","group_id"),
	CONSTRAINT "members_name_length" CHECK (char_length("members"."name") between 1 and 40),
	CONSTRAINT "members_birthday_valid" CHECK (("members"."birth_day" is null and "members"."birth_month" is null) or (
        "members"."birth_month" between 1 and 12 and "members"."birth_day" between 1 and
        case when "members"."birth_month" = 2 then 29
             when "members"."birth_month" in (4, 6, 9, 11) then 30
             else 31 end))
);
--> statement-breakpoint
CREATE TABLE "claims" (
	"idea_id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"idea_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"text" text NOT NULL,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comments_text_length" CHECK (char_length("comments"."text") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE "idea_contributors" (
	"idea_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	CONSTRAINT "idea_contributors_idea_id_member_id_pk" PRIMARY KEY("idea_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "idea_recipients" (
	"idea_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	CONSTRAINT "idea_recipients_idea_id_member_id_pk" PRIMARY KEY("idea_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "ideas" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" "idea_kind" NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"url" text,
	"price_cents" integer,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"given_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ideas_id_group_unique" UNIQUE("id","group_id"),
	CONSTRAINT "ideas_title_length" CHECK (char_length("ideas"."title") between 1 and 200),
	CONSTRAINT "ideas_note_length" CHECK ("ideas"."note" is null or char_length("ideas"."note") <= 2000),
	CONSTRAINT "ideas_url_length" CHECK ("ideas"."url" is null or char_length("ideas"."url") <= 2000),
	CONSTRAINT "ideas_price_positive" CHECK ("ideas"."price_cents" is null or "ideas"."price_cents" >= 0),
	CONSTRAINT "ideas_version_positive" CHECK ("ideas"."version" >= 1),
	CONSTRAINT "ideas_given_only_ideas" CHECK ("ideas"."given_at" is null or "ideas"."kind" = 'idea')
);
--> statement-breakpoint
CREATE TABLE "vetoes" (
	"idea_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"reason" "veto_reason" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vetoes_idea_id_member_id_pk" PRIMARY KEY("idea_id","member_id"),
	CONSTRAINT "vetoes_note_length" CHECK ("vetoes"."note" is null or char_length("vetoes"."note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_access" ADD CONSTRAINT "member_access_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_access" ADD CONSTRAINT "member_access_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_access" ADD CONSTRAINT "member_access_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_account_user_id_user_id_fk" FOREIGN KEY ("account_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_idea_fk" FOREIGN KEY ("idea_id","group_id") REFERENCES "public"."ideas"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_idea_fk" FOREIGN KEY ("idea_id","group_id") REFERENCES "public"."ideas"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_contributors" ADD CONSTRAINT "idea_contributors_idea_fk" FOREIGN KEY ("idea_id","group_id") REFERENCES "public"."ideas"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_contributors" ADD CONSTRAINT "idea_contributors_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_recipients" ADD CONSTRAINT "idea_recipients_idea_fk" FOREIGN KEY ("idea_id","group_id") REFERENCES "public"."ideas"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_recipients" ADD CONSTRAINT "idea_recipients_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_created_by_fk" FOREIGN KEY ("created_by","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_updated_by_fk" FOREIGN KEY ("updated_by","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vetoes" ADD CONSTRAINT "vetoes_idea_fk" FOREIGN KEY ("idea_id","group_id") REFERENCES "public"."ideas"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vetoes" ADD CONSTRAINT "vetoes_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "member_access_member_idx" ON "member_access" USING btree ("member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_name_unique" ON "members" USING btree ("group_id",lower("name")) WHERE "members"."removed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "members_one_organizer" ON "members" USING btree ("group_id") WHERE "members"."role" = 'organizer';--> statement-breakpoint
CREATE INDEX "claims_member_idx" ON "claims" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "comments_idea_idx" ON "comments" USING btree ("idea_id");--> statement-breakpoint
CREATE INDEX "idea_contributors_member_idx" ON "idea_contributors" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "idea_recipients_member_idx" ON "idea_recipients" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "ideas_group_idx" ON "ideas" USING btree ("group_id");