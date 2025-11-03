const express = require('express');
const https = require('https');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const RIOT_API_KEY = process.env.RIOT_API_KEY;

// Serve static files
app.use(express.static(path.join(__dirname)));

// API route for Riot API calls
app.get('/api/tracker', (req, res) => {
  if (!RIOT_API_KEY) {
    return res.status(400).json({ error: 'API key not configured' });
  }

  const { endpoint, region } = req.query;
  
  if (!endpoint) {
    return res.status(400).json({ error: 'Missing endpoint parameter' });
  }

  const options = {
    hostname: `${region || 'na1'}.api.riotgames.com`,
    path: endpoint,
    method: 'GET',
    headers: {
      'X-Riot-Token': RIOT_API_KEY
    }
  };

  const request = https.request(options, (response) => {
    let data = '';
    response.on('data', chunk => data += chunk);
    response.on('end', () => {
      try {
        res.status(response.statusCode).json(JSON.parse(data));
      } catch (e) {
        res.status(response.statusCode).send(data);
      }
    });
  });

  request.on('error', (error) => {
    res.status(500).json({ error: error.message });
  });

  request.end();
});

// Serve index.html for root path
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Dodge Tracker running on port ${PORT}`);
});
