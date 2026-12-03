# public.Accounts

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| Id | uuid |  | false | [public.AspNetUsers](public.AspNetUsers.md) |  |  |
| Name | varchar(120) |  | false |  |  |  |
| TimeZoneId | varchar(64) |  | false |  |  |  |
| Locale | varchar(32) |  | false |  |  |  |
| DefaultCurrencyCode | varchar(3) |  | false |  |  |  |
| DefaultCurrencySymbol | varchar(8) |  | true |  |  |  |
| DefaultCurrencyMinorUnit | integer |  | false |  |  |  |
| UnitSystem | varchar(16) |  | false |  |  |  |
| FirstDayOfWeek | varchar(16) |  | true |  |  |  |
| DateFormatOverride | varchar(32) |  | true |  |  |  |
| TimeFormatOverride | varchar(32) |  | true |  |  |  |
| Brand | varchar(32) |  | false |  |  |  |
| IsActive | boolean |  | false |  |  |  |
| Version | integer |  | false |  |  |  |
| AccountId | uuid |  | false |  |  |  |
| DefaultStepperUnit | varchar(16) | 'Individual'::character varying | false |  |  |  |
| Slug | varchar(32) |  | false |  |  |  |
| WorkerSaleAllocationPolicy | varchar(24) | 'AssignedFlocksOnly'::character varying | false |  |  |  |
| MaxDiscountBasisPoints | integer |  | true |  |  |  |
| CreatedAtUtc | timestamp with time zone |  | false |  |  |  |
| UpdatedAtUtc | timestamp with time zone |  | false |  |  |  |
| AllowConnectedApps | boolean | true | false |  |  |  |

## Viewpoints

| Name | Definition |
| ---- | ---------- |
| [Platform & operations](viewpoint-4.md) | Tenancy root, audit, jobs, idempotency, seeding bookkeeping. |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| Accounts_AccountId_not_null | n | NOT NULL "AccountId" |
| Accounts_AllowConnectedApps_not_null | n | NOT NULL "AllowConnectedApps" |
| Accounts_Brand_not_null | n | NOT NULL "Brand" |
| Accounts_CreatedAtUtc_not_null | n | NOT NULL "CreatedAtUtc" |
| Accounts_DefaultCurrencyCode_not_null | n | NOT NULL "DefaultCurrencyCode" |
| Accounts_DefaultCurrencyMinorUnit_not_null | n | NOT NULL "DefaultCurrencyMinorUnit" |
| Accounts_DefaultStepperUnit_not_null | n | NOT NULL "DefaultStepperUnit" |
| Accounts_Id_not_null | n | NOT NULL "Id" |
| Accounts_IsActive_not_null | n | NOT NULL "IsActive" |
| Accounts_Locale_not_null | n | NOT NULL "Locale" |
| Accounts_Name_not_null | n | NOT NULL "Name" |
| Accounts_Slug_not_null | n | NOT NULL "Slug" |
| Accounts_TimeZoneId_not_null | n | NOT NULL "TimeZoneId" |
| Accounts_UnitSystem_not_null | n | NOT NULL "UnitSystem" |
| Accounts_UpdatedAtUtc_not_null | n | NOT NULL "UpdatedAtUtc" |
| Accounts_Version_not_null | n | NOT NULL "Version" |
| Accounts_WorkerSaleAllocationPolicy_not_null | n | NOT NULL "WorkerSaleAllocationPolicy" |
| CK_Accounts_MaxDiscountBasisPoints | CHECK | CHECK ((("MaxDiscountBasisPoints" IS NULL) OR (("MaxDiscountBasisPoints" >= 0) AND ("MaxDiscountBasisPoints" <= 10000)))) |
| PK_Accounts | PRIMARY KEY | PRIMARY KEY ("Id") |

## Indexes

| Name | Definition |
| ---- | ---------- |
| PK_Accounts | CREATE UNIQUE INDEX "PK_Accounts" ON public."Accounts" USING btree ("Id") |
| IX_Accounts_Slug | CREATE UNIQUE INDEX "IX_Accounts_Slug" ON public."Accounts" USING btree ("Slug") |

## Triggers

| Name | Definition |
| ---- | ---------- |
| TR_Accounts_BusinessRecordTimestamps | CREATE TRIGGER "TR_Accounts_BusinessRecordTimestamps" BEFORE INSERT OR UPDATE ON public."Accounts" FOR EACH ROW EXECUTE FUNCTION "StampMutableBusinessRecord"() |

## Relations

```mermaid
erDiagram

"public.AspNetUsers" }o--|| "public.Accounts" : "FOREIGN KEY (#quot;AccountId#quot;) REFERENCES #quot;Accounts#quot;(#quot;Id#quot;) ON DELETE RESTRICT"

"public.Accounts" {
  uuid Id
  varchar_120_ Name
  varchar_64_ TimeZoneId
  varchar_32_ Locale
  varchar_3_ DefaultCurrencyCode
  varchar_8_ DefaultCurrencySymbol
  integer DefaultCurrencyMinorUnit
  varchar_16_ UnitSystem
  varchar_16_ FirstDayOfWeek
  varchar_32_ DateFormatOverride
  varchar_32_ TimeFormatOverride
  varchar_32_ Brand
  boolean IsActive
  integer Version
  uuid AccountId
  varchar_16_ DefaultStepperUnit
  varchar_32_ Slug
  varchar_24_ WorkerSaleAllocationPolicy
  integer MaxDiscountBasisPoints
  timestamp_with_time_zone CreatedAtUtc
  timestamp_with_time_zone UpdatedAtUtc
  boolean AllowConnectedApps
}
"public.AspNetUsers" {
  uuid Id
  uuid AccountId FK
  text DisplayName
  varchar_16_ Language
  boolean MustChangePassword
  varchar_256_ UserName
  varchar_256_ NormalizedUserName
  varchar_256_ Email
  varchar_256_ NormalizedEmail
  boolean EmailConfirmed
  text PasswordHash
  text SecurityStamp
  text ConcurrencyStamp
  text PhoneNumber
  boolean PhoneNumberConfirmed
  boolean TwoFactorEnabled
  timestamp_with_time_zone LockoutEnd
  boolean LockoutEnabled
  integer AccessFailedCount
  integer CredentialEpoch
  timestamp_with_time_zone DisabledAt
  uuid DisabledBy
  varchar_16_ PreferredStepperUnit
  integer StepUpLogoutEpoch
  timestamp_with_time_zone CreatedAtUtc
  timestamp_with_time_zone UpdatedAtUtc
  integer SecondFactorFailures
  timestamp_with_time_zone SecondFactorFailuresSince
  timestamp_with_time_zone SecondFactorRequiredSince
  bigint SecondFactorSignIns
  bigint SecondFactorWatermark
  integer PasskeyCount
  timestamp_with_time_zone PasskeySuggestedAt
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
