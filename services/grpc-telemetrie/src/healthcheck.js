const { grpc, Telemetrie } = require('./proto');
const c = new Telemetrie(`127.0.0.1:${process.env.PORT || 50051}`, grpc.credentials.createInsecure());
c.ListerAlertes({ limite: 1 }, { deadline: Date.now() + 2000 }, (e) => process.exit(e ? 1 : 0));
