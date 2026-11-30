% source: TM Appendix C, section 6.3
% note: <Overarching Properties> is marked but never bound in this (incomplete) argument
% expect: FAN-5
with these bindings
    <UtOPs> : The document “Understanding the Overarching Properties”, NASA/TM-2019-220292
    <MDSS> : Maneuver determination subsystem as defined by specified development artifacts (which must eventually be named)
    <Intent> :  “The defined intended behavior is correct and complete with respect to the desired behavior” as defined in <UtOPs>
    <Correctness> : “The <implementation> is correct with respect to its defined intended behavior, under foreseeable operating conditions” as defined in <UtOPs>
    <Innocuity> : “Any part of the <implementation> that is not required by the <defined intended behavior> has no <unacceptable impact>” as defined in <UtOPs>
    <DIB> : abbreviation for <defined intended behavior>
    <DeB> : abbreviation for <desired behavior>
    <desired behavior> :  “Needs and constraints expressed by the stakeholders (this includes those needs and constraints identified by the <safety assessment> and those mandated by regulations)” as defined in <UtOPs>
    <defined intended behavior> : “The record of the desired behavior” as defined in <UtOPs>
    <implementation> : “<item> or combination of inter-related <item>s for which acceptance or approval is being sought” as defined in <UtOPs>
    <foreseeable operating conditions> : “External and internal conditions in which the system is used, encompassing all known normal and abnormal conditions” as defined in <UtOPs>
    <unacceptable impact> : as defined in <UtOPs>
    <Correct-wrt-DIB> : <implementation> is shown through specified acceptable methods to meet specified acceptable satisfaction criteria (which must both eventually be named)
    <safety assessment> : see description in <UtOPs>
    <item> : see description in <UtOPs>

Believing
    <MDSS> possesses the <Overarching Properties>{pOPs}
is justified by these premises
    <MDSS> possesses <Intent>{pIntent}
    <MDSS> possesses <Correctness>{pCorrectness}
    <MDSS> possesses <Innocuity>{pInnocuity}

Believing
    {pIntent}
is justified by applying
    The definition of <Intent>
to these premises
    <MDSS> <DIB> is correct with respect to its <DeB>{DIBcorrect}
    <MDSS> <DIB> is complete with respect to its <DeB>{DIBcomplete}

Believing
    {pCorrectness}
is justified by applying
    The definition of <Correctness>
to these premises
    <MDSS> <implementation> is correct with respect to its <DIB> \
    {ImpcrtDIB}
    <Foreseeable operating conditions> are accounted for in the <DIB> \
    {FOCinDIB}

Believing
    {pInnocuity}
is justified by applying
    The definition of <Innocuity>
to these premises
    Every part of <MDSS> <implementation> is required by its <DIB> {impReq}

Believing
    {DIBcorrect}
is justified by these premises
    BelProp1              % believed universally and relevant
    BelProp2              % believed in domain and relevant
% Skipping some of the arguments given in the original

Believing
    {FOCinDIB}
is justified by these premises
    The <DIB> accounts for everything in <prevFOC>{DIBprevFOC}
    <MDSS> has the same <foreseeable operating conditions> as its predecessor{SameFOC}
with these bindings
    <prevFOC> : the collection of <foreseeable operating conditions> developed for the predecessor to <MDSS>
