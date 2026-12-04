const app = require('./app');

const PORT = Number(process.env.PORT || 8002);
app.listen(PORT, () => console.log(`[rest-portail-patient] http://localhost:${PORT}/api (Swagger : /docs)`));
