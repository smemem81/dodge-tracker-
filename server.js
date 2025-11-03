/*
* ======================================
* DODGE TOOL - BACKEND (server.js)
* ======================================
* VERSION 2.3 - Fixes gameEndTime bug (using gameEndTimestamp)
*/

const express = require('express');
const fetch = require('node-fetch');
const app = express();
const port = process.env.PORT || 3000;

// --- CONFIGURATION ---
const RIOT_API_KEY = process.env.RIOT_API_KEY || "YOUR_API_KEY_HERE"; // Set via environment variable
const DELAY_BETWEEN_PLAYERS = 2000; // 2 seconds
// ---------------------

// --- DATA CACHE ---
// championIdMap: { "266": "Aatrox" } (ID -> Image Key)
let championIdMap = {};
// championKeyMap: { "Wukong": "MonkeyKing" } (Display Name -> Image Key)
let championKeyMap = {};
let LATEST_PATCH_VERSION = "14.10.1"; // Default, will be updated.
// ---------------------

app.use(express.json());
app.use(express.static('.'));

// --- HELPER FUNCTIONS ---

const delay = ms => new Promise(res => setTimeout(res, ms));

const getPlatformUrl = (region) => {
    const platforms = {
        'BR1': 'br1.api.riotgames.com', 'EUN1': 'eun1.api.riotgames.com',
        'EUW1': 'euw1.api.riotgames.com', 'JP1': 'jp1.api.riotgames.com',
        'KR': 'kr.api.riotgames.com', 'LA1': 'la1.api.riotgames.com',
        'LA2': 'la2.api.riotgames.com', 'NA1': 'na1.api.riotgames.com',
        'OC1': 'oc1.api.riotgames.com', 'TR1': 'tr1.api.riotgames.com',
        'RU': 'ru.api.riotgames.com', 'PH2': 'ph2.api.riotgames.com',
        'SG2': 'sg2.api.riotgames.com', 'TH2': 'th2.api.riotgames.com',
        'TW2': 'tw2.api.riotgames.com', 'VN2': 'vn2.api.riotgames.com',
    };
    return platforms[region.toUpperCase()];
}

const getRegionalUrl = (region) => {
    const regionMap = {
        'BR1': 'americas.api.riotgames.com', 'LA1': 'americas.api.riotgames.com', 'LA2': 'americas.api.riotgames.com', 'NA1': 'americas.api.riotgames.com',
        'EUN1': 'europe.api.riotgames.com', 'EUW1': 'europe.api.riotgames.com', 'TR1': 'europe.api.riotgames.com', 'RU': 'europe.api.riotgames.com',
        'JP1': 'asia.api.riotgames.com', 'KR': 'asia.api.riotgames.com', 'PH2': 'asia.api.riotgames.com', 'SG2': 'asia.api.riotgames.com', 'TH2': 'asia.api.riotgames.com', 'TW2': 'asia.api.riotgames.com', 'VN2': 'asia.api.riotgames.com',
    };
    return regionMap[region.toUpperCase()];
}

/**
 * Loads the latest patch version and champion data from Data Dragon.
 * This runs once when the server starts.
 */
const loadChampionData = async () => {
    try {
        console.log("[Data Dragon] Fetching latest patch version...");
        const versionResponse = await fetch('https://ddragon.leagueoflegends.com/api/versions.json');
        const versions = await versionResponse.json();
        LATEST_PATCH_VERSION = versions[0];
        console.log(`[Data Dragon] Latest patch set to: ${LATEST_PATCH_VERSION}`);

        console.log("[Data Dragon] Fetching champion.json...");
        const response = await fetch(`https://ddragon.leagueoflegends.com/cdn/${LATEST_PATCH_VERSION}/data/en_US/champion.json`);
        const json = await response.json();
        const champions = json.data;

        const tempIdMap = {};
        const tempKeyMap = {};

        // data.Wukong = { id: "MonkeyKing", key: "62", name: "Wukong" }
        for (const champKey in champions) {
            const champData = champions[champKey];
            // ID -> Image Key (e.g., "62" -> "MonkeyKing")
            tempIdMap[champData.key] = champData.id;
            // Name -> Image Key (e.g., "Wukong" -> "MonkeyKing")
            tempKeyMap[champData.name] = champData.id;
        }

        championIdMap = tempIdMap;
        championKeyMap = tempKeyMap;
        console.log(`[Data Dragon] Loaded ${Object.keys(championIdMap).length} champions.`);

    } catch (error) {
        console.error("[Data Dragon] Failed to load champion data:", error);
    }
}

/**
 * Gets the correct champion image key (e.g., "Wukong" -> "MonkeyKing")
 * This is used for all image URLs.
 */
const getChampionKey = (champName) => {
    // Check the Name -> Image Key map first
    if (championKeyMap[champName]) {
        return championKeyMap[champName];
    }
    // If not found, assume the name is the key (e.g., "Qiyana")
    return champName; 
}

/**
 * Converts a list of champion IDs to champion IMAGE KEYS.
 * (e.g., ["62"] -> ["MonkeyKing"])
 */
const convertBanIdsToImageKeys = (banIds) => {
    return banIds.map(id => championIdMap[id] || 'Unknown'); // Use the ID -> Image Key map
}


const riotApiRequest = async (url) => {
    try {
        const response = await fetch(url, {
            headers: { "X-Riot-Token": RIOT_API_KEY }
        });
        if (response.status === 404) {
            console.log(`[API 404] Not found: ${url}`);
            return null;
        }
        if (response.status === 429) {
            console.warn(`[API 429] RATE LIMIT HIT. Waiting 10s...`);
            await delay(10000);
            return null;
        }
        if (!response.ok) {
            console.error(`[API Error ${response.status}] URL: ${url}`);
            return null;
        }
        return await response.json();
    } catch (error) {
        console.error(`[Fetch Error] ${error.message}`);
        console.error(`Full URL causing error: ${url}`);
        return null;
    }
}

/**
 * Processes data for a single match
 */
const processMatchData = (matchData, puuid) => {
    if (!matchData || !matchData.info) return null;

    const info = matchData.info;
    let trackedPlayerStats = null;
    let win = false;
    const team1BanIds = [];
    const team2BanIds = [];
    const team1 = [];
    const team2 = [];

    info.teams[0].bans.forEach(ban => team1BanIds.push(ban.championId));
    info.teams[1].bans.forEach(ban => team2BanIds.push(ban.championId));

    for (const p of info.participants) {
        // p.championName is the Display Name (e.g., "Wukong")
        const participant = {
            gameName: p.riotIdGameName,
            tagLine: `#${p.riotIdTagline}`,
            championPlayed: getChampionKey(p.championName) // Convert "Wukong" -> "MonkeyKing"
        };
        if (p.teamId === 100) team1.push(participant);
        else team2.push(participant);

        if (p.puuid === puuid) {
            trackedPlayerStats = {
                championPlayed: getChampionKey(p.championName), // Convert "Wukong" -> "MonkeyKing"
                kda: `${p.kills}/${p.deaths}/${p.assists}`,
                win: p.win
            };
            win = p.win;
        }
    }

    // Convert Ban IDs (e.g., "62") to Image Keys (e.g., "MonkeyKing")
    const team1Bans = convertBanIdsToImageKeys(team1BanIds);
    const team2Bans = convertBanIdsToImageKeys(team2BanIds);

    return {
        win: win,
        championPlayed: trackedPlayerStats ? trackedPlayerStats.championPlayed : 'Unknown',
        kda: trackedPlayerStats ? trackedPlayerStats.kda : 'N/A',
        team1Bans: team1Bans, 
        team2Bans: team2Bans,
        team1: team1,
        team2: team2,
    };
}


/**
 * The main function. Gets the complete status for one player.
 */
const getPlayerStatus = async (region, gameName, tagLine, champToTrack) => {
    const platform = getPlatformUrl(region);
    const regional = getRegionalUrl(region);
    
    // --- 1. Get PUUID from Riot ID ---
    const accountData = await riotApiRequest(`https://${regional}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`);
    if (!accountData) return { status: 'ERROR', statusMessage: 'Player Not Found', id: `${region}-${gameName}-${tagLine}` };
    
    const puuid = accountData.puuid;

    // --- 2. Get Summoner ID & Profile Icon ID from PUUID ---
    const summonerData = await riotApiRequest(`https://${platform}/lol/summoner/v4/summoners/by-puuid/${puuid}`);
    if (!summonerData) return { status: 'ERROR', statusMessage: 'Summoner Not Found', id: `${region}-${gameName}-${tagLine}` };

    const summonerId = summonerData.id;
    const profileIconId = summonerData.profileIconId;
    const profileIconUrl = `https://ddragon.leagueoflegends.com/cdn/${LATEST_PATCH_VERSION}/img/profileicon/${profileIconId}.png`;

    // --- FIX: Convert tracked champ name to its image key for comparison ---
    // e.g., "Wukong" -> "MonkeyKing"
    const champImageKey = getChampionKey(champToTrack) || champToTrack;

    // --- 3. Check for Live Game ---
    const liveGameData = await riotApiRequest(`https://${platform}/lol/spectator/v4/active-games/by-summoner/${summonerId}`);

    if (liveGameData) {
        // --- PLAYER IS IN A LIVE GAME ---
        const gameStartTime = liveGameData.gameStartTime;
        const elapsedSeconds = Math.floor((Date.now() - gameStartTime) / 1000);
        
        const blueBanIds = liveGameData.bannedChampions.filter(b => b.teamId === 100).map(b => b.championId);
        const redBanIds = liveGameData.bannedChampions.filter(b => b.teamId === 200).map(b => b.championId);
        
        // Convert Ban IDs (e.g., "62") to Image Keys (e.g., "MonkeyKing")
        const blueBans = convertBanIdsToImageKeys(blueBanIds);
        const redBans = convertBanIdsToImageKeys(redBanIds);
        const allBans = [...blueBans, ...redBans];
        
        // Compare "MonkeyKing" to "MonkeyKing"
        const champBanned = allBans.some(ban => ban.toLowerCase() === champImageKey.toLowerCase());

        return {
            status: 'IN_GAME',
            statusMessage: `IN GAME (${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, '0')})`,
            isChampBanned: champBanned,
            profileIconUrl: profileIconUrl,
            liveGameDetails: {
                gameStartTime: gameStartTime,
                team1Bans: blueBans,
                team2Bans: redBans,
                team1: liveGameData.participants
                    .filter(p => p.teamId === 100)
                    .map(p => ({ gameName: p.riotIdGameName, tagLine: `#${p.riotIdTagline}`, championPlayed: championIdMap[p.championId] || 'Unknown' })),
                team2: liveGameData.participants
                    .filter(p => p.teamId === 200)
                    .map(p => ({ gameName: p.riotIdGameName, tagLine: `#${p.riotIdTagline}`, championPlayed: championIdMap[p.championId] || 'Unknown' }))
            }
        };
    }

    // --- 4. NOT IN GAME. Get last match. ---
    const matchList = await riotApiRequest(`https://${regional}/lol/match/v5/matches/by-puuid/${puuid}/ids?count=1`);
    if (!matchList || matchList.length === 0) {
        return { status: 'LOW_RISK', statusMessage: 'No recent games', isChampBanned: null, profileIconUrl: profileIconUrl };
    }

    const lastMatchId = matchList[0];
    
    // (MATCH-V5) /lol/match/v5/matches/{matchId}
    const matchData = await riotApiRequest(`https://${regional}/lol/match/v5/matches/${lastMatchId}`);
    if (!matchData || !matchData.info) {
        return { status: 'ERROR', statusMessage: 'Match History Error', isChampBanned: null, profileIconUrl: profileIconUrl };
    }

    // --- 5. Process Last Match Data ---
    
    // --- THIS IS THE FIX ---
    // Was: gameEndTime (deprecated)
    // Now: gameEndTimestamp (correct)
    const gameEndTimestamp = matchData.info.gameEndTimestamp; 
    
    let minutesAgo = 0; // Default to 0
    if (gameEndTimestamp && typeof gameEndTimestamp === 'number' && gameEndTimestamp > 0) {
        minutesAgo = Math.floor((Date.now() - gameEndTimestamp) / 60000);
    }
    
    const fullMatchDetails = processMatchData(matchData, puuid); 
    
    // Compare "MonkeyKing" to "MonkeyKing"
    const champBanned = [...(fullMatchDetails.team1Bans || []), ...(fullMatchDetails.team2Bans || [])]
        .some(ban => ban.toLowerCase() === champImageKey.toLowerCase());

    const status = minutesAgo <= 10 ? 'HIGH_RISK' : 'LOW_RISK';
    
    return {
        status: status,
        statusMessage: `${status.replace('_', ' ')} (${minutesAgo}m ago)`,
        isChampBanned: champBanned,
        profileIconUrl: profileIconUrl,
        lastMatchDetails: fullMatchDetails
    };
}


// --- THE MAIN API ENDPOINT ---
app.post('/check-status', async (req, res) => {
    const { players, champToTrack } = req.body;
    console.log(`[Server] Received check request for ${players.length} players. Tracking: ${champToTrack}`);
    
    const allStatuses = [];
    
    for (const player of players) {
        console.log(`[Server] Checking ${player.gameName}#${player.tagLine} on ${player.region}...`);
        const status = await getPlayerStatus(player.region, player.gameName, player.tagLine, champToTrack);
        allStatuses.push({ ...status, id: player.id });
        await delay(DELAY_BETWEEN_PLAYERS);
    }

    console.log(`[Server] Check complete. Sending ${allStatuses.length} statuses to frontend.`);
    res.json(allStatuses);
});

// Start the server
// We now load champion data *before* starting the server.
console.log("[Server] Initializing...");
loadChampionData().then(() => {
    app.listen(port, () => {
        console.log(`====================================================`);
        console.log(`  Dodge Tool Backend Server IS RUNNING`);
        console.log(`  Please open http://localhost:${port} in your browser.`);
        console.log(`====================================================`);
    });
});

