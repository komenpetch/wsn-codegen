//
// One sink and three sensors, all in radio range of each other.
// Each node runs the generated EbWsn application on stock INET modules.
//
import inet.node.inet.SensorNode;
import inet.physicallayer.wireless.apsk.packetlevel.ApskScalarRadioMedium;

network SensorNetwork
{
    @display("bgb=400,300");
    submodules:
        radioMedium: ApskScalarRadioMedium {
            @display("p=50,50");
        }
        sink: SensorNode {
            @display("p=200,150;i=misc/sensorgateway");
        }
        sensor1: SensorNode {
            @display("p=100,100;i=misc/sensor2");
        }
        sensor2: SensorNode {
            @display("p=300,100;i=misc/sensor2");
        }
        sensor3: SensorNode {
            @display("p=200,250;i=misc/sensor2");
        }
}
