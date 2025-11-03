const http = require('http');

module.exports = (req, res) => {
  const apiKey = process.env.RIOT_API_KEY;
  
  if (!apiKey) {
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
      'X-Riot-Token': apiKey
    }
  };

  const request = http.request(options, (response) => {
    let data = '';
    response.on('data', chunk => data += chunk);
    response.on('end', () => {
      res.status(response.statusCode).json(JSON.parse(data));
    });
  });

  request.on('error', (error) => {
    res.status(500).json({ error: error.message });
  });

  request.end();
};
