// Adresses des services internes (noms de conteneurs dans Docker, localhost en développement)
module.exports = {
  port: Number(process.env.PORT || 8000),
  soap: process.env.SOAP_URL || 'http://localhost:8001',
  rest: process.env.REST_URL || 'http://localhost:8002',
  graphql: process.env.GRAPHQL_URL || 'http://localhost:8003',
  orchestrateur: process.env.ORCHESTRATEUR_URL || 'http://localhost:8004',
  grpc: process.env.GRPC_ADDR || 'localhost:50051',
  origines: (process.env.CORS_ORIGINES || '*').split(','),
};
