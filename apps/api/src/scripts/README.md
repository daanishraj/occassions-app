# Daily Notifications Script

This directory contains scripts for sending daily SMS notifications to users about their occasions.

## Overview

The daily notification script (`daily-notifications.ts`) finds every occasion due today and sends each affected user one combined SMS:

- **On the day:** every occasion whose date is today.
- **Advance reminders:** occasions whose `remindDaysBefore` (1, 3, 7 or 14) is set and whose date is that many days from today.

Feb 29 occasions are treated as Feb 28 in non-leap years. Dates are computed in UTC (the server's clock). See `docs/features/advance-reminders.md` for the design decisions.

## Features

- ✅ Finds everything due today (on-the-day + advance reminders) in one database query
- ✅ Retrieves phone numbers from Clerk, only for users with something due
- ✅ Builds one combined message per user (today's occasions grouped by type, then "Coming up")
- ✅ Sends SMS via Twilio
- ✅ Comprehensive logging with error handling
- ✅ Continues processing even if individual messages fail
- ✅ Provides detailed statistics at completion

## Usage

### Prerequisites

1. Install dependencies:
   ```bash
   npm install
   ```

2. Ensure your database is set up and migrated:
   ```bash
   npm run prisma:migrate
   ```

3. Set up environment variables:
   ```bash
   # Copy the example environment file
   cp env.example .env
   
   # Edit .env with your actual credentials
   # Required variables:
   # - DATABASE_URL
   # - CLERK_SECRET_KEY
   # - TWILIO_ACCOUNT_SID
   # - TWILIO_AUTH_TOKEN
   # - TWILIO_FROM_NUMBER
   ```

### Running the Script

#### Development Mode (with ts-node)
```bash
npm run daily-notifications
```

#### Production Mode (compiled)
```bash
npm run daily-notifications:build
npm run daily-notifications:run
```

#### Testing flags
```bash
# Print messages instead of sending, pretending today is Mar 9, 2027 (UTC)
npm run daily-notifications -- --dry-run --date=2027-03-09

# Only process one Clerk user (combine with --dry-run, or send for real to that user only)
npm run daily-notifications -- --dry-run --user=user_abc123
```
With no flags the script uses today's date, sends real SMS and processes all users.

### Scheduling

To run this script daily, you can set up a cron job:

```bash
# Add to crontab to run daily at 9 AM
0 9 * * * cd /path/to/your/api && npm run daily-notifications:run
```

Or use GitHub Actions, AWS Lambda, or other scheduling services.

## Configuration

The script uses environment variables for all sensitive credentials:

- **Twilio**: Account SID, Auth Token, and From Number
- **Clerk**: Secret Key for user data access
- **Database**: Database connection URL

See `env.example` file for the complete list of required environment variables.

To configure:
1. Copy `env.example` to `.env`
2. Fill in your actual credentials
3. Ensure `.env` is in `.gitignore`

## Message Format

The script constructs messages in this format:

```
These lovely people have their birthday today!
John, Jane

These lovely people have their anniversary today!
Alice & Bob

Coming up:
Mum's birthday tomorrow (March 10)
Sam's birthday in 3 days (March 12)
```
Sections appear only when they have entries; heads-ups are sorted soonest first.

## Logging

All operations are logged using the built-in logger utility. The script logs:

- Script start/completion
- Number of users found
- Phone number retrieval results
- Occasion filtering results
- Message sending success/failure
- Final statistics (users processed, messages sent, etc.)
- Any errors encountered

## Error Handling

- If a user has no phone number, they are skipped
- If Twilio fails to send a message, the error is logged but processing continues
- If Clerk fails to fetch user data, the error is logged but processing continues
- Database connection errors will cause the script to exit

## File Structure

```
src/scripts/
├── daily-notifications.ts    # Main script
└── utils/
    ├── twilio.ts            # Twilio SMS service
    ├── clerk.ts             # Clerk user data service
    └── due-occasions.ts     # What's due today + message building (pure, unit-tested)
```

## Dependencies

- `@prisma/client` - Database access
- `@clerk/clerk-sdk-node` - User data from Clerk
- `twilio` - SMS messaging
- `ts-node` - TypeScript execution
