# Dodge Tool - League of Legends Tracker

A web application to track League of Legends players and check if your champion is banned in their games.

## Features

- Track multiple players across different regions
- Real-time game status checking
- Champion ban detection
- Match history viewing
- Clean, dark-themed UI

## Setup Instructions

### Prerequisites

- Node.js (v14 or higher)
- A Riot Games API Key (get one from [Riot Developer Portal](https://developer.riotgames.com/))

### Installation

1. Install dependencies:
```bash
npm install
```

2. Set up your environment variables:
   - Copy `.env.example` to `.env`
   - Add your Riot API key to the `.env` file

3. Start the server:
```bash
npm start
```

4. Open your browser and navigate to `http://localhost:3000`

## Deployment

This application can be deployed to various platforms:

- **Render**: Supports Node.js apps with environment variables
- **Railway**: Easy deployment with automatic HTTPS
- **Heroku**: Classic platform with free tier options
- **Vercel/Netlify**: For serverless deployment

Make sure to set the `RIOT_API_KEY` environment variable in your hosting platform's settings.

## Environment Variables

- `RIOT_API_KEY` (required): Your Riot Games API key
- `PORT` (optional): Server port (defaults to 3000)

## License

ISC
