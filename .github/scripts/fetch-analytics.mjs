import { writeFile, rename } from 'node:fs/promises';

const apiRemedy = 'Enable the YouTube Analytics API in Google Cloud project viralforge-youtube-516700.';
for (const name of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN']) {
  if (!process.env[name]) {
    console.error(`Missing required secret ${name}.`);
    process.exit(1);
  }
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reasons = body.error?.errors?.map((item) => item.reason) ?? [];
    if (response.status === 403 && (reasons.includes('accessNotConfigured') || body.error?.status === 'PERMISSION_DENIED')) {
      throw new Error(apiRemedy);
    }
    throw new Error(`Google API request failed (${response.status}): ${body.error?.message ?? 'unknown error'}`);
  }
  return body;
}

const form = new URLSearchParams({
  client_id: process.env.GOOGLE_CLIENT_ID,
  client_secret: process.env.GOOGLE_CLIENT_SECRET,
  refresh_token: process.env.YOUTUBE_REFRESH_TOKEN,
  grant_type: 'refresh_token',
});
const token = await request('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: form,
});
if (!token.access_token) throw new Error('OAuth token exchange returned no access token.');

const date = (value) => value.toISOString().slice(0, 10);
const end = new Date();
end.setUTCDate(end.getUTCDate() - 1);
const start = new Date(end);
start.setUTCDate(start.getUTCDate() - 27);
const startDate = date(start);
const endDate = date(end);
const analyticsUrl = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
const common = {
  ids: 'channel==MINE',
  startDate,
  endDate,
};
const analytics = async (dimensions, metrics, extra = {}) => {
  const url = new URL(analyticsUrl);
  for (const [key, value] of Object.entries({ ...common, dimensions, metrics, ...extra })) url.searchParams.set(key, value);
  return request(url, { headers: { authorization: `Bearer ${token.access_token}` } });
};

const daily = await analytics('day', 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,likes,comments,videoThumbnailImpressions,videoThumbnailImpressionsClickRate');
const videosReport = await analytics('video', 'views,estimatedMinutesWatched,averageViewPercentage', { sort: '-views', maxResults: '5' });
const headers = daily.columnHeaders?.map((column) => column.name) ?? [];
const asRow = (row, names) => Object.fromEntries(names.map((name, index) => [name, row[index]]));
const dailyRows = (daily.rows ?? []).map((row) => asRow(row, headers));
const videoHeaders = videosReport.columnHeaders?.map((column) => column.name) ?? [];
const videoRows = (videosReport.rows ?? []).map((row) => asRow(row, videoHeaders));
const videoIds = videoRows.map((row) => row.video).filter(Boolean);
let titleById = {};
if (videoIds.length) {
  const videoUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  videoUrl.searchParams.set('part', 'snippet');
  videoUrl.searchParams.set('id', videoIds.join(','));
  const videos = await request(videoUrl, { headers: { authorization: `Bearer ${token.access_token}` } });
  titleById = Object.fromEntries((videos.items ?? []).map((item) => [item.id, item.snippet?.title ?? 'Untitled video']));
}

const sum = (key) => dailyRows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
const impressions = sum('videoThumbnailImpressions');
const clickRate = impressions
  ? dailyRows.reduce((total, row) => total + (Number(row.videoThumbnailImpressions) || 0) * (Number(row.videoThumbnailImpressionsClickRate) || 0), 0) / impressions
  : 0;
const snapshot = {
  channelName: 'Brainfile',
  startDate,
  endDate,
  importedAt: new Date().toISOString(),
  views: sum('views'),
  estimatedMinutesWatched: sum('estimatedMinutesWatched'),
  averageViewDuration: sum('views') ? dailyRows.reduce((total, row) => total + (Number(row.views) || 0) * (Number(row.averageViewDuration) || 0), 0) / sum('views') : 0,
  averageViewPercentage: sum('views') ? dailyRows.reduce((total, row) => total + (Number(row.views) || 0) * (Number(row.averageViewPercentage) || 0), 0) / sum('views') : 0,
  subscriberGained: sum('subscribersGained'),
  likes: sum('likes'),
  comments: sum('comments'),
  impressions,
  impressionsClickRate: clickRate,
  // Studio-compatible aliases retained to align with normalize-analytics.mjs.
  ctr: clickRate,
  retention: sum('views') ? dailyRows.reduce((total, row) => total + (Number(row.views) || 0) * (Number(row.averageViewPercentage) || 0), 0) / sum('views') : 0,
  subscribers: sum('subscribersGained'),
  dailyViews: dailyRows.map((row) => ({ date: row.day, views: Number(row.views) || 0 })),
  videos: videoRows.map((row) => ({
    id: row.video,
    title: titleById[row.video] ?? 'Untitled video',
    views: Number(row.views) || 0,
    estimatedMinutesWatched: Number(row.estimatedMinutesWatched) || 0,
    averageViewPercentage: Number(row.averageViewPercentage) || 0,
  })),
};

const temporaryPath = 'analytics.json.tmp';
await writeFile(temporaryPath, `${JSON.stringify(snapshot, null, 2)}\n`, { mode: 0o600 });
await rename(temporaryPath, 'analytics.json');
console.log(`Updated analytics for ${startDate} through ${endDate}: ${snapshot.views} views.`);
