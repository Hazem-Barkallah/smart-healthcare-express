const app = require('./app');

const PORT = Number(process.env.PORT || 8003);
app.listen(PORT, () => console.log(`[graphql-tableau-bord] http://localhost:${PORT}/graphql`));
