CREATE TYPE "public"."occasion_type" AS ENUM('birthday', 'christmas', 'wedding', 'secret_santa', 'other');--> statement-breakpoint
CREATE TABLE "draw_assignments" (
	"occasion_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"giver_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"opened_at" timestamp with time zone,
	CONSTRAINT "draw_assignments_occasion_id_giver_id_pk" PRIMARY KEY("occasion_id","giver_id"),
	CONSTRAINT "draw_assignments_recipient_unique" UNIQUE("occasion_id","recipient_id"),
	CONSTRAINT "draw_assignments_not_self" CHECK ("draw_assignments"."giver_id" <> "draw_assignments"."recipient_id")
);
--> statement-breakpoint
CREATE TABLE "draw_exclusions" (
	"occasion_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_a" uuid NOT NULL,
	"member_b" uuid NOT NULL,
	CONSTRAINT "draw_exclusions_occasion_id_member_a_member_b_pk" PRIMARY KEY("occasion_id","member_a","member_b"),
	CONSTRAINT "draw_exclusions_ordered" CHECK ("draw_exclusions"."member_a" < "draw_exclusions"."member_b")
);
--> statement-breakpoint
CREATE TABLE "draw_participants" (
	"occasion_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	CONSTRAINT "draw_participants_occasion_id_member_id_pk" PRIMARY KEY("occasion_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "occasion_people" (
	"occasion_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	CONSTRAINT "occasion_people_occasion_id_member_id_pk" PRIMARY KEY("occasion_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "occasions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"group_id" uuid NOT NULL,
	"type" "occasion_type" NOT NULL,
	"title" text NOT NULL,
	"date" date NOT NULL,
	"budget_cents" integer,
	"created_by" uuid NOT NULL,
	"drawn_at" timestamp with time zone,
	"draw_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "occasions_id_group_unique" UNIQUE("id","group_id"),
	CONSTRAINT "occasions_title_length" CHECK (char_length("occasions"."title") between 1 and 80),
	CONSTRAINT "occasions_not_birthday" CHECK ("occasions"."type" <> 'birthday'),
	CONSTRAINT "occasions_budget_positive" CHECK ("occasions"."budget_cents" is null or "occasions"."budget_cents" >= 0),
	CONSTRAINT "occasions_draw_only_rounds" CHECK (("occasions"."drawn_at" is null and "occasions"."draw_count" = 0) or "occasions"."type" = 'secret_santa')
);
--> statement-breakpoint
ALTER TABLE "ideas" ADD COLUMN "occasion_id" uuid;--> statement-breakpoint
ALTER TABLE "draw_assignments" ADD CONSTRAINT "draw_assignments_occasion_fk" FOREIGN KEY ("occasion_id","group_id") REFERENCES "public"."occasions"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_assignments" ADD CONSTRAINT "draw_assignments_giver_fk" FOREIGN KEY ("occasion_id","giver_id") REFERENCES "public"."draw_participants"("occasion_id","member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_assignments" ADD CONSTRAINT "draw_assignments_recipient_fk" FOREIGN KEY ("occasion_id","recipient_id") REFERENCES "public"."draw_participants"("occasion_id","member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_exclusions" ADD CONSTRAINT "draw_exclusions_occasion_fk" FOREIGN KEY ("occasion_id","group_id") REFERENCES "public"."occasions"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_exclusions" ADD CONSTRAINT "draw_exclusions_a_fk" FOREIGN KEY ("occasion_id","member_a") REFERENCES "public"."draw_participants"("occasion_id","member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_exclusions" ADD CONSTRAINT "draw_exclusions_b_fk" FOREIGN KEY ("occasion_id","member_b") REFERENCES "public"."draw_participants"("occasion_id","member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_participants" ADD CONSTRAINT "draw_participants_occasion_fk" FOREIGN KEY ("occasion_id","group_id") REFERENCES "public"."occasions"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_participants" ADD CONSTRAINT "draw_participants_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occasion_people" ADD CONSTRAINT "occasion_people_occasion_fk" FOREIGN KEY ("occasion_id","group_id") REFERENCES "public"."occasions"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occasion_people" ADD CONSTRAINT "occasion_people_member_fk" FOREIGN KEY ("member_id","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occasions" ADD CONSTRAINT "occasions_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occasions" ADD CONSTRAINT "occasions_created_by_fk" FOREIGN KEY ("created_by","group_id") REFERENCES "public"."members"("id","group_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "draw_assignments_recipient_idx" ON "draw_assignments" USING btree ("recipient_id");--> statement-breakpoint
CREATE INDEX "draw_participants_member_idx" ON "draw_participants" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "occasion_people_member_idx" ON "occasion_people" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "occasions_group_date_idx" ON "occasions" USING btree ("group_id","date");--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_occasion_fk" FOREIGN KEY ("occasion_id","group_id") REFERENCES "public"."occasions"("id","group_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ideas_occasion_idx" ON "ideas" USING btree ("occasion_id");