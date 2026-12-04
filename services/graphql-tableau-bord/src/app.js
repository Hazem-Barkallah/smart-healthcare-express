const fs = require('fs');
const path = require('path');
const express = require('express');
const { createYoga, createSchema } = require('graphql-yoga');
const { resolvers } = require('./resolvers');

const SDL = process.env.SCHEMA_PATH || path.resolve(__dirname, '../../../contracts/graphql/tableau-bord.graphql');
const typeDefs = fs.readFileSync(SDL, 'utf8');

const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers }),
  graphqlEndpoint: '/graphql',
  graphiql: true,       // interface de test sur GET /graphql
  maskedErrors: false,
  logging: 'warn',
});

const app = express();
app.get('/health', (req, res) => res.json({ service: 'graphql-tableau-bord', statut: 'UP' }));
app.get('/schema.graphql', (req, res) => res.type('text/plain').send(typeDefs));
app.use(yoga.graphqlEndpoint, yoga); // GraphQL Yoga monté comme middleware Express

module.exports = app;
