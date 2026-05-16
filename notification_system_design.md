# Notification System Design

## Stage 1

### Core actions
- Fetch notifications for the current user.
- Fetch only unread notifications.
- Mark a notification as read.
- Mark multiple notifications as read or all as read.
- Get notification counts and unread summaries.
- Subscribe to real-time notification updates.
- Fetch notification preferences or channel settings.

### REST API contract

#### 1. Fetch all notifications
- Method: `GET`
- Endpoint: `/api/notifications`
- Headers:
  - `Authorization: Bearer eyJ....`
  - `Accept: application/json`
- Response:
  ```json
  {
    "notifications": [
      {
        "id": "d146095a-0d86-4834-9869-3900814576bc",
        "type": "Result",
        "title": "Mid-sem scores available",
        "message": "Your mid-sem result is published.",
        "isRead": false,
        "createdAt": "2026-04-22T17:51:30Z",
        "importance": 2
      }
    ]
  }
  ```

#### 2. Fetch unread notifications only
- Method: `GET`
- Endpoint: `/api/notifications/unread`
- Response:
  ```json
  {
    "notifications": [
      {
        "id": "b283218f-ea5a-4b7c-93a9-1f2f240d64b0",
        "type": "Placement",
        "title": "Recruiter event",
        "message": "CSX Corporation hiring event.",
        "createdAt": "2026-04-22T17:51:18Z",
        "importance": 3
      }
    ]
  }
  ```

#### 3. Mark notification as read
- Method: `POST`
- Endpoint: `/api/notifications/mark-read`
- Request:
  ```json
  {
    "notificationId": "d146095a-0d86-4834-9869-3900814576bc"
  }
  ```
- Response:
  ```json
  {
    "status": "success",
    "notificationId": "d146095a-0d86-4834-9869-3900814576bc"
  }
  ```

#### 4. Mark all notifications as read
- Method: `POST`
- Endpoint: `/api/notifications/mark-all-read`
- Request:
  ```json
  {
    "userId": 1042
  }
  ```
- Response:
  ```json
  {
    "status": "success",
    "markedCount": 18
  }
  ```

#### 5. Notification summary
- Method: `GET`
- Endpoint: `/api/notifications/summary`
- Response:
  ```json
  {
    "unreadCount": 7,
    "topPriority": [
      {
        "id": "b283218f-ea5a-4b7c-93a9-1f2f240d64b0",
        "type": "Placement",
        "message": "CSX Corporation hiring",
        "createdAt": "2026-04-22T17:51:18Z"
      }
    ]
  }
  ```

### Real-time notifications
- Use Server-Sent Events (SSE) or WebSocket for real-time delivery.
- Endpoint: `GET /api/notifications/stream`
- Headers:
  - `Accept: text/event-stream`
  - `Authorization: Bearer <token>`
- Example event payload:
  ```json
  {
    "event": "notification-created",
    "data": {
      "id": "...",
      "type": "Event",
      "message": "Career fair tomorrow",
      "createdAt": "2026-04-22T18:05:00Z"
    }
  }
  ```
- Fallback: Poll `/api/notifications/unread` every 10-15 seconds for clients unable to maintain a stream.

## Stage 2

### Recommended database
I recommend PostgreSQL.

- Strong relational guarantees for user-to-notification associations.
- Rich indexing, partial indexes, and partitioning for large notification volumes.
- Easy support for query patterns such as unread counts, per-user feeds, and range scans.

### Schema

#### `users`
- `id SERIAL PRIMARY KEY`
- `email VARCHAR(255) UNIQUE NOT NULL`
- `name VARCHAR(255) NOT NULL`

#### `notifications`
- `id UUID PRIMARY KEY`
- `type VARCHAR(32) NOT NULL`
- `title TEXT NOT NULL`
- `message TEXT NOT NULL`
- `created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()`
- `importance INT NOT NULL DEFAULT 1`

#### `student_notifications`
- `id SERIAL PRIMARY KEY`
- `student_id INT NOT NULL REFERENCES users(id)`
- `notification_id UUID NOT NULL REFERENCES notifications(id)`
- `is_read BOOLEAN NOT NULL DEFAULT FALSE`
- `read_at TIMESTAMP WITH TIME ZONE NULL`
- `delivered_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()`

### Growth problems
1. Index size growth
   - Solution: partition by `student_id` range or time.
2. Large table scans for unread queries
   - Solution: add composite indexes and use keyset pagination.
3. High write volume during mass notification sends
   - Solution: batch inserts, use queue-based writers, and write replicas.
4. Increased read latency for real-time feeds
   - Solution: use caches or precomputed summary tables.

### Example queries

- Fetch notifications for a user:
  ```sql
  SELECT n.id,
         n.type,
         n.title,
         n.message,
         sn.is_read,
         n.created_at
  FROM student_notifications sn
  JOIN notifications n ON n.id = sn.notification_id
  WHERE sn.student_id = $1
  ORDER BY n.created_at DESC
  LIMIT $2 OFFSET $3;
  ```

- Fetch unread notifications:
  ```sql
  SELECT n.id,
         n.type,
         n.title,
         n.message,
         n.created_at
  FROM student_notifications sn
  JOIN notifications n ON n.id = sn.notification_id
  WHERE sn.student_id = $1
    AND sn.is_read = FALSE
  ORDER BY n.created_at DESC
  LIMIT $2;
  ```

- Mark notification as read:
  ```sql
  UPDATE student_notifications
  SET is_read = TRUE,
      read_at = NOW()
  WHERE student_id = $1
    AND notification_id = $2;
  ```

## Stage 3

### Query correctness
The query is not accurate. It should specify selected columns, for example:
```sql
SELECT *
FROM notifications
WHERE studentID = 1042
  AND isRead = false
ORDER BY createdAt DESC;
```

### Why it is slow
- If there is no composite index on `(studentID, isRead, createdAt)`, the database may perform a full table scan.
- Ordering by `createdAt` also forces sorting unless the query can use an index.
- With 5,000,000 notifications, scanning millions of rows for each user is expensive.

### Recommended change
Create a covering partial index:
```sql
CREATE INDEX idx_notifications_student_unread_created
ON notifications (studentID, createdAt DESC)
WHERE isRead = false;
```
This index allows the database to efficiently satisfy the filter and order.

### Effectiveness of indexing every column
- Adding indexes on every column is not safe.
- Each index increases storage, slows writes, and degrades insert/update performance.
- Effective indexing should target actual query patterns, not every column.

### Example query for placement notifications in last 7 days
```sql
SELECT DISTINCT studentID
FROM notifications
WHERE notificationType = 'Placement'
  AND createdAt >= NOW() - INTERVAL '7 days';
```

## Stage 4

### Suggested performance improvements
1. Cache unread counts and top notifications per student.
   - Pros: fast page load, reduced DB reads.
   - Cons: cache invalidation complexity.
2. Use a real-time push channel.
   - Pros: avoids polling and repeated fetches.
   - Cons: adds infrastructure complexity.
3. Precompute notification feeds for active users.
   - Pros: quick reads for page loads.
   - Cons: higher write amplification.
4. Add pagination and lazy loading.
   - Pros: smaller payloads and faster responses.
   - Cons: additional client-side handling.

### Recommended solution
- Use a read-optimized cache or materialized view for unread notification summary.
- Keep the DB for writes and archival reads.
- Push new notifications to clients via SSE/WebSocket so the page does not query the backend on every load.

## Stage 5

### Shortcomings of the pseudocode
- Synchronous per-student processing is slow.
- No retry or error handling for failed emails.
- Partial failure can leave inconsistent state.
- Saving to DB and sending email in the same loop couples I/O and makes the path fragile.

### What to do when email fails for 200 students
- Do not abort the entire operation.
- Record failures and retry with exponential backoff.
- Persist task state in a reliable queue.
- Use idempotent operations so retries do not create duplicates.

### Reliable redesign
- Emit a notification creation event.
- Persist the notification once.
- Enqueue delivery jobs for email and in-app channels separately.
- Use worker processes to process the queue and retry failures.
- Keep DB writes and email delivery decoupled for resilience.

### Revised pseudocode
```python
function notify_all(student_ids, message):
    operation_id = create_notification_batch(message)
    for student_id in student_ids:
        save_notification_request(student_id, operation_id, message)
        enqueue_delivery_job(student_id, operation_id)

function worker_process():
    while job = dequeue_delivery_job():
        try:
            send_email(job.student_id, job.message)
            mark_email_delivered(job.id)
        except transient_error:
            retry_job(job)
        except permanent_error:
            mark_job_failed(job.id)

function push_notifications():
    for student_id in student_ids:
        publish_realtime_event(student_id, message)
```

### Should saving to DB and sending email happen together?
No. They should be decoupled.
- Saving to DB ensures the notification exists even if the email delivery fails.
- Email delivery should be managed as an asynchronous side effect.
- This approach makes the system more durable and easier to recover.

## Stage 6

### Priority inbox approach
- Assign weights to notification types: `Placement > Result > Event`.
- Combine weight with recency to compute a ranking score.
- Use a size-limited min-heap to maintain top `n` items efficiently as notifications arrive.

### Code design
- Fetch notifications from the API.
- Normalize the timestamp and type.
- Compute a combined score: `score = weight * 1e9 + timestamp`.
- Maintain a top-10 min-heap while streaming notifications.

### Efficient maintenance
- For a continuous stream, keep a min-heap of size `n`.
- Each new notification is compared to the heap root.
- If the heap is full and the new item is higher priority, replace the root.
- This is `O(log n)` per update and keeps top-10 maintenance efficient.

### Additional notes
- This approach supports dynamic notifications without needing a full resort for every new message.
- In a real system, the same logic can be expressed as a DB query with computed priority score and `ORDER BY`.
